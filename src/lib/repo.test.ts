import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { createRecord, createWork, logProgress, progressLogId, purgeOldProgressChanges, remove, removeProgressChanges, removeRecord, removeWorkProgressChanges, setProgress, startNewRound } from './repo'
import { addDays, today } from './date'

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('records', () => {
  it('numbers rounds and keeps old rounds when starting again', async () => {
    const w = await createWork({ title: 'A', type: 'anime' })
    const r1 = await createRecord(w.id, { status: 'done', progress: { current: 12, total: 12, unit: '集', infinite: false } })
    const r2 = await startNewRound(r1)
    expect(r2.round).toBe(2)
    expect(r2.progress.current).toBe(0)
    expect(r2.progress.total).toBe(12)
    expect(await db.records.where('workId').equals(w.id).count()).toBe(2)
  })

  it('starts the work on the first progress and gives every round a start date', async () => {
    const w = await createWork({ title: 'B', type: 'book' })
    let r = await createRecord(w.id, { progress: { current: 0, total: 100, unit: '%', infinite: false } })
    r = await setProgress(r, 7)
    expect(r.status).toBe('doing')
    expect(r.start).not.toBe('')
    expect(r.progress.current).toBe(7)
  })

  it('finishes at the total, but never for infinite progress', async () => {
    const w = await createWork({ title: 'C', type: 'anime' })
    const r = await createRecord(w.id, { progress: { current: 0, total: 12, unit: '集', infinite: false } })
    expect((await setProgress(r, 12)).status).toBe('done')
    const inf = await createRecord(w.id, { progress: { current: 0, total: 12, unit: '集', infinite: true } })
    expect((await setProgress(inf, 50)).status).toBe('doing')
  })

  it('logs where a round got to, once per day, and the latest value of the day wins', async () => {
    const w = await createWork({ title: 'E', type: 'anime' })
    let r = await createRecord(w.id, { progress: { current: 0, total: 12, unit: '集', infinite: false } })
    r = await setProgress(r, 3)
    r = await setProgress(r, 5)
    const logs = await db.progressLogs.where('recordId').equals(r.id).toArray()
    expect(logs).toHaveLength(1)
    expect(logs[0]!.value).toBe(5)
    await logProgress(r, 2, '2026-01-01')
    expect(await db.progressLogs.where('recordId').equals(r.id).count()).toBe(2)
    await removeRecord(r.id)
    expect((await db.progressLogs.where('recordId').equals(r.id).toArray()).every((l) => l.deleted)).toBe(true)
  })

  it('removing only marks the row', async () => {
    const w = await createWork({ title: 'D', type: 'movie' })
    await remove('works', w.id)
    expect((await db.works.get(w.id))?.deleted).toBe(true)
  })

  it('starts a day range from the latest live entry, ignoring deleted ones', async () => {
    const w = await createWork({ title: 'G', type: 'anime' })
    const r = await createRecord(w.id, {
      progress: { current: 2, total: 47, unit: '集', infinite: false },
    })
    const day = today()
    await logProgress(r, 12, addDays(day, -3))
    await db.progressLogs.put({
      id: progressLogId(r.id, addDays(day, -1)),
      updatedAt: Date.now(),
      workId: r.workId,
      recordId: r.id,
      date: addDays(day, -1),
      value: 15,
      from: 12,
      deleted: true,
    })
    await setProgress(r, 17)
    const log = await db.progressLogs.get(progressLogId(r.id, day))
    expect(log?.value).toBe(17)
    expect(log?.from).toBe(12)
  })
})

describe('progress changes', () => {
  it('records every edit with its exact time and values, and removes them with the round', async () => {
    const w = await createWork({ title: 'H', type: 'anime' })
    let r = await createRecord(w.id, { progress: { current: 0, total: 12, unit: '集', infinite: false } })
    const before = Date.now()
    r = await setProgress(r, 3)
    r = await setProgress(r, 5)
    const changes = (await db.progressChanges.where('recordId').equals(r.id).toArray()).sort((a, b) => a.before - b.before)
    expect(changes).toHaveLength(2)
    expect(changes[0]).toMatchObject({ workId: w.id, recordId: r.id, round: 1, before: 0, after: 3, unit: '集' })
    expect(changes[1]).toMatchObject({ workId: w.id, recordId: r.id, round: 1, before: 3, after: 5, unit: '集' })
    expect(changes.every((c) => c.at >= before && c.at <= Date.now())).toBe(true)
    await removeRecord(r.id)
    expect((await db.progressChanges.where('recordId').equals(r.id).toArray()).every((c) => c.deleted)).toBe(true)
  })

  it('keeps edits for one year and removes the older ones', async () => {
    const w = await createWork({ title: 'I', type: 'anime' })
    const r = await createRecord(w.id)
    const now = new Date(2026, 11, 27, 12).getTime()
    const row = (id: string, at: number) => ({ id, updatedAt: at, workId: w.id, recordId: r.id, round: 1, at, before: 0, after: 1, unit: '集' })
    const oldAt = new Date(2025, 11, 27, 11, 59).getTime()
    const keptAt = new Date(2025, 11, 27, 12).getTime()
    await db.progressChanges.bulkPut([row('old', oldAt), row('kept', keptAt)])
    expect(await purgeOldProgressChanges(now)).toBe(1)
    expect((await db.progressChanges.get('old'))?.deleted).toBe(true)
    expect((await db.progressChanges.get('kept'))?.deleted).toBeFalsy()
  })

  it('can delete one progress edit or all edits of one work', async () => {
    const w = await createWork({ title: 'J', type: 'anime' })
    const other = await createWork({ title: 'K', type: 'anime' })
    const r = await createRecord(w.id)
    const at = Date.now()
    const row = (id: string, workId: string) => ({ id, updatedAt: at, workId, recordId: r.id, round: 1, at, before: 0, after: 1, unit: '集' })
    await db.progressChanges.bulkPut([row('a', w.id), row('b', w.id), row('c', other.id)])
    await removeProgressChanges(['a'])
    expect((await db.progressChanges.get('a'))?.deleted).toBe(true)
    expect((await db.progressChanges.get('b'))?.deleted).toBeFalsy()
    await removeProgressChanges(['b', 'a'])
    expect((await db.progressChanges.get('b'))?.deleted).toBe(true)
    await db.progressChanges.update('b', { deleted: false, updatedAt: at })
    await removeWorkProgressChanges(w.id)
    expect((await db.progressChanges.get('b'))?.deleted).toBe(true)
    expect((await db.progressChanges.get('c'))?.deleted).toBeFalsy()
  })
})
