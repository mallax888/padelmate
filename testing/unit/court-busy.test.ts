// Unit checks for taken court times (lib/court-busy.ts): read in pages so a busy fortnight is never cut off at the
// database's 1,000-row limit, a failed read never reads as "all free", and the Quiet/Busy and free-time sums.
// Run: npx -y tsx@4.19.2 testing/unit/court-busy.test.ts
import assert from 'node:assert/strict'
import { readBusyDays, readBusy, busyByCourtFrom, dayBusynessFrom, coversDays, fullLevel, fullWord } from '@/lib/court-busy'

let pass = 0
const check = async (name: string, fn: () => Promise<void> | void) => { await fn(); pass++; console.log('PASS ' + name) }

// A pretend database: `total` taken rows, handed back at most 1,000 at a time like the real one.
const fakeDb = (total: number, fail = false) => {
  const asked: string[] = []
  const table = (name: string) => {
    let from = 0, to = 999
    const q: any = {
      select: () => q, in: () => q, eq: () => q, order: () => q,
      range: (a: number, b: number) => { from = a; to = Math.min(b, a + 999); return q },
      then: (res: any) => {
        asked.push(`${name}:${from}`)
        if (fail) return res({ data: null, error: { message: 'offline' } })
        const n = Math.max(0, Math.min(total, to + 1) - from)
        return res({ data: Array.from({ length: n }, (_, i) => ({ court_id: 'c1', date: '2026-12-10', start_time: '07:00:00', duration_minutes: 60, i: from + i })), error: null })
      },
    }
    return q
  }
  return { from: table, asked }
}

const main = async () => {
  await check('a date\'s line: none lit with nothing booked, then 1 quiet, 2 filling up, 3 nearly full, and the words agree', () => {
    assert.deepEqual([0, 0.01, 0.29, 0.3, 0.69, 0.7, 1].map(fullLevel), [0, 1, 1, 2, 2, 3, 3])
    assert.deepEqual([0, 0.2, 0.5, 0.9].map(fullWord), ['quiet', 'quiet', 'filling up', 'nearly full'])
  })
  await check('Reads every page: 2,345 taken rows all come back', async () => {
    const db = fakeDb(2345)
    const rows = await readBusyDays(db, ['c1'], ['2026-12-10'])
    assert.equal(rows.length, 2345)
    assert.deepEqual(db.asked, ['court_busy:0', 'court_busy:1000', 'court_busy:2000'])
    assert.equal(rows[0].start_time, '07:00')
  })
  await check('Exactly 1,000 rows: one more look, then stops', async () => {
    const db = fakeDb(1000)
    assert.equal((await readBusyDays(db, ['c1'], ['2026-12-10'])).length, 1000)
    assert.equal(db.asked.length, 2)
  })
  await check('Nothing to read: no trip to the database', async () => {
    const db = fakeDb(5)
    assert.deepEqual(await readBusyDays(db, [], ['2026-12-10']), [])
    assert.equal(db.asked.length, 0)
  })
  await check('No signal: a strict read fails rather than saying "all free"', async () => {
    await assert.rejects(readBusyDays(fakeDb(0, true), ['c1'], ['2026-12-10']))
    await assert.rejects(readBusy(fakeDb(0, true), (q: any) => q.select(), { strict: true }))
    assert.deepEqual(await readBusy(fakeDb(0, true), (q: any) => q.select()), []) // older callers unchanged
  })
  await check('Taken half-hours per court', () => {
    const busy = busyByCourtFrom([{ court_id: 'a', start_time: '10:00', duration_minutes: 90 }], ['a', 'b'])
    assert.deepEqual(Array.from(busy.a), [600, 630, 660])
    assert.equal(busy.b.size, 0)
  })
  await check('Quiet/Busy: share of the day booked across the courts', () => {
    const d = dayBusynessFrom([{ date: 'x', duration_minutes: 450 }, { date: 'x', duration_minutes: 450 }], ['x', 'y'], 2)
    assert.equal(d.x, 0.5) // 900 of 2 courts × 900 minutes
    assert.equal(d.y, 0)
    assert.deepEqual(dayBusynessFrom([], ['x'], 0), {})
  })
  await check('Days sent with the page only count for that club and those days', () => {
    const b = { venue: 'v', dates: ['d1', 'd2'], rows: [] }
    assert.ok(coversDays(b, 'v', ['d2']))
    assert.ok(!coversDays(b, 'w', ['d1']))
    assert.ok(!coversDays(b, 'v', ['d3']))
    assert.ok(!coversDays(null, 'v', ['d1']))
  })
  console.log(`\n${pass} passed, 0 failed`)
}
main().catch(e => { console.error(e); process.exit(1) })
