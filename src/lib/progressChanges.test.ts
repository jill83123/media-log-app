import { describe, expect, it } from 'vitest'
import type { ProgressChange } from '@/db/types'
import { groupProgressChanges, isExpiredProgressChange, progressChangeCutoff, progressChangeDiff, progressValueText } from './progressChanges'

describe('progress changes', () => {
  it('keeps edits for one calendar year', () => {
    const now = new Date(2026, 11, 27, 12).getTime()
    const cutoff = new Date(2025, 11, 27, 12).getTime()
    expect(progressChangeCutoff(now)).toBe(cutoff)
    expect(isExpiredProgressChange(cutoff - 1, now)).toBe(true)
    expect(isExpiredProgressChange(cutoff, now)).toBe(false)
    expect(isExpiredProgressChange(now, now)).toBe(false)
  })

  it('formats values and differences', () => {
    expect(progressValueText(3, '集')).toBe('3 集')
    expect(progressValueText(5, '%')).toBe('5%')
    expect(progressChangeDiff({ before: 3, after: 5, unit: '集' })).toBe('（+2 集）')
    expect(progressChangeDiff({ before: 8, after: 5, unit: '%' })).toBe('（−3%）')
    expect(progressChangeDiff({ before: 5, after: 5, unit: '集' })).toBe('')
  })

  it('merges edits of the same round within one minute into one before → after row', () => {
    const at = new Date(2026, 11, 27, 15, 44, 0).getTime()
    const row = (id: string, before: number, after: number, offset: number, patch: Partial<ProgressChange> = {}): ProgressChange => ({
      id, updatedAt: at + offset, workId: 'w', recordId: 'r', round: 1, at: at + offset, before, after, unit: '%', ...patch,
    })
    const groups = groupProgressChanges([
      row('a', 0, 1, 0),
      row('b', 1, 2, 1000),
      row('c', 2, 3, 2000),
      row('d', 3, 4, 60000),
      row('f', 0, 5, 0, { recordId: 'r2' }),
    ])
    expect(groups).toHaveLength(3)
    expect(groups[0]).toMatchObject({ ids: ['d'], before: 3, after: 4 })
    expect(groups[1]).toMatchObject({ ids: ['a', 'b', 'c'], before: 0, after: 3, round: 1 })
    expect(groups[2]).toMatchObject({ ids: ['f'], recordId: 'r2' })
  })
})
