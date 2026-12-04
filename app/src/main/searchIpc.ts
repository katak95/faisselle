import { app, ipcMain } from 'electron'
import { matchSearchPeople, searchPersonKey } from '../shared/searchPeople'
import { language as uiLanguage } from '../shared/i18n'
import { isId } from './ipcArgs'
import { isFake } from './paths'
import type { Store } from './store'

export function hookSearch(store: Store) {
  ipcMain.handle('search:people', () => store.searchPeople())
  ipcMain.handle('search:query', async (_e, q: unknown, folder: unknown, filters: unknown) => {
    if (typeof q !== 'string') return []
    const query = q.slice(0, 200)
    if (filters !== undefined && (!Array.isArray(filters) || filters.length > 20 || filters.some(p =>
      !p || typeof p.name !== 'string' || !(p.email === null || typeof p.email === 'string')))) return []
    const people = (filters ?? []) as Array<{ name: string; email: string | null }>
    // Recent meetings need no attendee directory scan.
    const known = query.trim() || people.length ? store.searchPeople() : []
    if (people.some(p => !known.some(k => searchPersonKey(k) === searchPersonKey(p)))) return []
    const personSearch = people.length > 0 || matchSearchPeople(query, known).matches.length > 0
    // opened from a folder's page: only its meetings
    const sp = isId(folder) ? folder : undefined
    // fake mode: short questions answer late, so a test can see an older answer never replace a newer one
    if (isFake() && process.env.YOGURT_FAKE_SEARCH_SLOW === '1' && query.trim().length <= 4) await new Promise((r) => setTimeout(r, 1000))
    const hits = query.trim() || personSearch
      ? store.search(query, personSearch ? Infinity : 30, sp, { locale: app.getLocale(), language: uiLanguage(), people })
      : undefined
    if (hits && !hits.length) return []
    const cards = store.meetingCards({ limit: hits?.length ?? 3, folder: sp, ids: hits?.map(h => h.meetingId) })
    const byId = new Map(cards.map(c => [c.id, c]))
    return (hits ?? cards.map(c => ({ meetingId: c.id, parts: [], confident: false }))).flatMap(hit => {
      const card = byId.get(hit.meetingId)
      if (!card) return []
      const folder = card.folders?.find(f => f.id === sp) ?? card.folders?.[0]
      return [{ meetingId: card.id, title: card.title, startedAt: card.startedAt, attendees: card.attendees,
        folder, preview: card.preview, parts: hit.parts, confident: hit.confident }]
    })
  })
}
