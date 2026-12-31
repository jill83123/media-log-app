import { describe, expect, it } from 'vitest'
import { MIN_AUTO_CHECK_GAP_MS, autoCheckDue } from './updateSchedule'

describe('autoCheckDue', () => {
  it('never checks while the app is hidden', () => {
    expect(autoCheckDue(0, 10 * MIN_AUTO_CHECK_GAP_MS, false)).toBe(false)
  })

  it('checks on the first event and after the gap has passed', () => {
    expect(autoCheckDue(0, 10 * MIN_AUTO_CHECK_GAP_MS, true)).toBe(true)
    expect(autoCheckDue(1000, 1000 + MIN_AUTO_CHECK_GAP_MS, true)).toBe(true)
  })

  it('skips events that fire right after a recent check', () => {
    expect(autoCheckDue(1000, 1000 + MIN_AUTO_CHECK_GAP_MS - 1, true)).toBe(false)
  })
})
