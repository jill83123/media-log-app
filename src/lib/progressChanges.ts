import type { ProgressChange } from '@/db/types'

/** how many calendar years of progress edits are kept */
export const PROGRESS_CHANGE_RETENTION_YEARS = 1

/** the earliest moment still kept at `now`; anything made before it is removed */
export function progressChangeCutoff(now = Date.now()): number {
  const d = new Date(now)
  d.setFullYear(d.getFullYear() - PROGRESS_CHANGE_RETENTION_YEARS)
  return d.getTime()
}

/** whether an edit made at `at` has fallen outside the retention window */
export function isExpiredProgressChange(at: number, now = Date.now()): boolean {
  return at < progressChangeCutoff(now)
}

/** One row in the history sheet: edits of the same round within the same minute are shown together. */
export interface ProgressChangeGroup extends Omit<ProgressChange, 'id' | 'updatedAt' | 'deleted'> {
  key: string
  /** every stored row behind this row, so deleting it removes the whole minute's edits */
  ids: string[]
}

/** folds edits of the same round and unit within one minute into a single before → after row (newest minute first) */
export function groupProgressChanges(changes: ProgressChange[]): ProgressChangeGroup[] {
  const groups = new Map<string, ProgressChangeGroup>()
  for (const c of [...changes].sort((a, b) => a.at - b.at)) {
    const key = `${c.recordId}|${Math.floor(c.at / 60000)}|${c.unit}`
    const g = groups.get(key)
    if (!g) {
      groups.set(key, { key, ids: [c.id], workId: c.workId, recordId: c.recordId, round: c.round, at: c.at, before: c.before, after: c.after, unit: c.unit })
    } else {
      g.ids.push(c.id)
      g.at = c.at
      g.after = c.after
    }
  }
  return [...groups.values()].sort((a, b) => b.at - a.at)
}

/** "7%" or "12 集" */
export function progressValueText(value: number, unit: string): string {
  return unit === '%' ? `${value}%` : `${value} ${unit}`.trim()
}

/** the difference in an edit: "（+2 集）" / "（−3%）", or '' when nothing changed */
export function progressChangeDiff(c: Pick<ProgressChange, 'before' | 'after' | 'unit'>): string {
  const d = c.after - c.before
  if (!d) return ''
  const sign = d > 0 ? '+' : '−'
  return `（${sign}${progressValueText(Math.abs(d), c.unit)}）`
}
