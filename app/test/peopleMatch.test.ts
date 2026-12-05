import { describe, expect, it } from 'vitest'
import { emailName, matchingEmailAttendee } from '../src/shared/people'

describe('matchingEmailAttendee', () => {
  it.each(['jamie', 'jamie.quill', 'jamie_quill', 'jamie-quill', 'jamiequill', 'jquill', 'jamieq', 'quill.jamie', 'quill'])('matches the %s local part with either email-only name representation', local => {
    const email = `${local}@example.test`
    for (const name of [email, emailName(email)]) {
      const person = { name, email }
      expect(matchingEmailAttendee('Jamie Quill', [person])).toBe(person)
      expect(person).toEqual({ name, email })
    }
  })

  it('matches case-insensitively and uses the first and last words of longer names', () => {
    const person = { name: 'JQUILL@EXAMPLE.TEST', email: ' JQUILL@EXAMPLE.TEST ' }
    expect(matchingEmailAttendee('  Jamie  Robin Quill  ', [person])).toBe(person)
  })

  it.each([
    ['rené.álvarez', 'Rene Alvarez'], ['rene.alvarez', 'René Álvarez'], ['rene.alvarez', 'Rene\u0301 A\u0301lvarez'],
  ])('ignores accents in %s and %s', (local, name) => {
    const person = { name: `${local}@example.test`, email: `${local}@example.test` }
    expect(matchingEmailAttendee(name, [person])).toBe(person)
  })

  it('leaves two matching invitees ambiguous in either order', () => {
    const people = ['jamie', 'jquill'].map(local => ({ name: `${local}@example.test`, email: `${local}@example.test` }))
    expect(matchingEmailAttendee('Jamie Quill', people)).toBeUndefined()
    expect(matchingEmailAttendee('Jamie Quill', [...people].reverse())).toBeUndefined()
  })

  it.each(['Jamie Quinn', 'Jamie Quill', 'JQuill'])('preserves the real name %s', name => {
    expect(matchingEmailAttendee('Jamie Quill', [{ name, email: 'jquill@example.test' }])).toBeUndefined()
  })

  it('preserves real capitalization of a full-name fallback', () => {
    expect(matchingEmailAttendee('Jamie Robin Quill', [{ name: 'Jamie Quill', email: 'jamie.quill@example.test' }])).toBeUndefined()
  })

  it('matches a one-word call name only to that whole local part', () => {
    const person = { name: 'jamie@example.test', email: 'jamie@example.test' }
    expect(matchingEmailAttendee('Jamie', [person])).toBe(person)
    for (const local of ['jquill', 'jamieq', 'jamie.quill']) {
      expect(matchingEmailAttendee('Jamie', [{ name: `${local}@example.test`, email: `${local}@example.test` }])).toBeUndefined()
    }
  })

  it('does not match an absent address, unrelated local part, suffix, or empty call name', () => {
    const people = [{ name: 'Jamie', email: null }, ...['someone', 'jquill2', 'jquill+sales'].map(local => ({ name: `${local}@example.test`, email: `${local}@example.test` }))]
    expect(matchingEmailAttendee('Jamie Quill', people)).toBeUndefined()
    expect(matchingEmailAttendee(' ', [{ name: 'jamie@example.test', email: 'jamie@example.test' }])).toBeUndefined()
    expect(matchingEmailAttendee('Jamie Quill', [])).toBeUndefined()
  })
})
