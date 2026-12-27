import { describe, expect, it } from 'vitest'
import { defaultRoles, defaultSourcesFor, joinRoles, rolesOf, sourcesFor, suitableSourcesFor, type SourceId } from './search'

describe('creator roles', () => {
  it('takes a single text as the director for films and shows, the author otherwise', () => {
    expect(rolesOf({ creators: '宮崎駿', type: 'movie' })).toEqual({ director: '宮崎駿' })
    expect(rolesOf({ creators: '東野圭吾', type: 'novel' })).toEqual({ author: '東野圭吾' })
    expect(rolesOf({ creators: '', roles: undefined })).toEqual({})
    expect(rolesOf({ creators: 'x', roles: { studio: 'MADHOUSE' } })).toEqual({ studio: 'MADHOUSE' })
  })
  it('switches on only the author at first, the director for films', () => {
    const all = { author: '山田鐘人', director: '斎藤圭一郎', studio: 'MADHOUSE', publisher: '小學館' }
    expect(defaultRoles(all, 'anime')).toEqual(['author'])
    expect(defaultRoles(all, 'movie')).toEqual(['director'])
    // no author: the first one that exists, so the choice is not empty
    expect(defaultRoles({ director: '甲', studio: '乙' }, 'anime')).toEqual(['director'])
    expect(defaultRoles({}, 'anime')).toEqual([])
  })
  it('joins the switched-on names once each, in a fixed order', () => {
    const all = { author: '甲', director: '乙', studio: '丙、甲' }
    expect(joinRoles(all, ['studio', 'author'])).toBe('甲、丙')
    expect(joinRoles(all, [])).toBe('')
  })
})

describe('sources by type', () => {
  it('offers 金石堂 for manga and asks it by default, while 博客來 starts off', () => {
    expect(suitableSourcesFor('manga')).toContain('kingstone')
    expect(defaultSourcesFor('manga')).toContain('kingstone')
    expect(sourcesFor('manga')).toContain('kingstone')
    expect(defaultSourcesFor('book')).not.toContain('books')
  })
  it('shares one source list for manga, novel and book', () => {
    const mine: Record<string, SourceId[]> = { book: ['kingstone', 'books'] }
    expect(sourcesFor('manga', mine)).toEqual(['kingstone', 'books'])
    expect(sourcesFor('novel', mine)).toEqual(['kingstone', 'books'])
    expect(sourcesFor('book', mine)).toEqual(['kingstone', 'books'])
    expect(suitableSourcesFor('manga')).toEqual(suitableSourcesFor('book'))
  })
  it('keeps the user order and drops sources that do not suit the type', () => {
    expect(sourcesFor('manga', { manga: ['kingstone', 'gamer', 'bangumi'] })).toEqual(['kingstone', 'bangumi'])
  })
  it('starts a custom type with every source off, while still offering all of them', () => {
    expect(defaultSourcesFor('c_test1234')).toEqual([])
    expect(sourcesFor('c_test1234')).toEqual([])
    expect(suitableSourcesFor('c_test1234')).toHaveLength(8)
    expect(sourcesFor('c_test1234', { c_test1234: ['bangumi'] })).toEqual(['bangumi'])
  })
})
