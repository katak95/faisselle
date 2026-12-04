import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openStore, type Store } from '../src/main/store'
import { hookSearch } from '../src/main/searchIpc'

const handlers = new Map<string, (...args: unknown[]) => unknown>()
vi.mock('electron', () => ({ default: {}, app: { getLocale: () => 'en-US' },
  ipcMain: { handle: (channel: string, handler: (...args: unknown[]) => unknown) => handlers.set(channel, handler) },
}))
const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)
let store: Store
const person = { name: 'Sample Participant', email: 'participant@example.test' }
const make = (startedAt: number) => store.createMeeting({ title: `Sample meeting ${startedAt}`, startedAt, endedAt: startedAt + 1,
  eventId: null, app: null, state: 'done', attendees: [person] })
beforeEach(() => { store = openStore(':memory:'); hookSearch(store) })
afterEach(() => { store.close(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.useRealTimers() })

it('returns three recent cards without scanning attendees, with folder scope and trash respected', async () => {
  const folder = store.createFolder('Sample folder', { color: 'teal', icon: 'folder' })
  const meetings = Array.from({ length: 6 }, (_, i) => make(i))
  store.trashMeeting(meetings[5].id)
  store.addToFolder(folder.id, meetings[0].id)
  store.setNotes(meetings[0].id, { mine: 'Sample preview' })
  const people = vi.spyOn(store, 'searchPeople')
  const search = vi.spyOn(store, 'search')
  for (const q of ['', '   ']) {
    expect(await call('search:query', q, undefined, [])).toMatchObject([4, 3, 2].map(i => ({ meetingId: meetings[i].id, parts: [] })))
  }
  expect(await call('search:query', '', folder.id)).toEqual([expect.objectContaining({ meetingId: meetings[0].id,
    attendees: [person], preview: 'Sample preview', folder: expect.objectContaining({ id: folder.id, color: 'teal' }), parts: [] })])
  expect(await call('search:query', '', 'missing')).toEqual([])
  expect(people).not.toHaveBeenCalled()
  expect(search).not.toHaveBeenCalled()
})

it('keeps typed and explicit person searches and validates untrusted filters', async () => {
  const meeting = make(1)
  expect(await call('search:people')).toEqual([person])
  for (const [q, filters] of [['Sample Participant', undefined], ['', [person]], ['Sample', []]] as const) {
    expect(await call('search:query', q, undefined, filters)).toMatchObject([{ meetingId: meeting.id }])
  }
  const people = vi.spyOn(store, 'searchPeople')
  for (const filters of [null, {}, [null], [{ name: 12, email: null }], [{ name: 'Sample', email: 12 }], Array(21).fill(person)]) {
    expect(await call('search:query', '', undefined, filters)).toEqual([])
  }
  expect(await call('search:query', null)).toEqual([])
  expect(people).not.toHaveBeenCalled()
  expect(await call('search:query', '', undefined, [{ name: 'Unknown Participant', email: null }])).toEqual([])
})

it('preserves the fake slow-query switch for CI races and propagates read failures', async () => {
  vi.useFakeTimers()
  vi.stubEnv('YOGURT_FAKE', '1'); vi.stubEnv('YOGURT_FAKE_SEARCH_SLOW', '1')
  const settled = vi.fn()
  const request = (call('search:query', '') as Promise<unknown>).then(settled)
  await vi.advanceTimersByTimeAsync(999)
  expect(settled).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  await request
  expect(settled).toHaveBeenCalledWith([])
  vi.unstubAllEnvs()
  vi.spyOn(store, 'meetingCards').mockImplementation(() => { throw new Error('read failed') })
  await expect(call('search:query', '')).rejects.toThrow('read failed')
})
