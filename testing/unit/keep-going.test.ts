// Unit checks for "Keep it going" (lib/regulars-rules.ts): when four more weekly games can be added, which dates they
// are, and when a run is over. Run: npx -y tsx@4.19.2 testing/unit/keep-going.test.ts
import assert from 'node:assert/strict'
import { canKeepGoing, extendedRun, lastRunStart, nextRunDates, runOver, seriesDates, weekRows } from '@/lib/regulars-rules'
import { BOOK_AHEAD_DAYS } from '@/lib/plan-rules'

let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }
const NZ = 'Pacific/Auckland', at = (s: string) => Date.parse(s + '+13:00')
const run = { start_date: '2027-01-06', weeks: 4, start_time: '18:00:00' }

check('the next four dates carry straight on', () => assert.deepEqual(nextRunDates(run), ['2027-02-03', '2027-02-10', '2027-02-17', '2027-02-24']))
check('on offer from the day after the first game, by the club’s clock, and not before', () => {
  assert.equal(canKeepGoing(run, NZ, at('2027-01-06T23:59:00')), false)
  assert.equal(canKeepGoing(run, NZ, at('2027-01-07T00:01:00')), true)
})
check('…which is the very day the slot opens to everyone else', () => {
  const lastBookable = (today: string) => new Date(Date.parse(today + 'T12:00:00Z') + (BOOK_AHEAD_DAYS - 1) * 864e5).toISOString().slice(0, 10)
  assert.equal(lastBookable('2027-01-07'), nextRunDates(run)[0])
})
check('…until two days before that slot, when it would have to be paid for; then the run is over', () => {
  assert.equal(canKeepGoing(run, NZ, at('2027-02-01T17:59:00')), true)
  assert.equal(canKeepGoing(run, NZ, at('2027-02-01T18:00:00')), false)
  assert.equal(runOver(run, NZ, at('2027-02-01T17:59:00')), false)
  assert.equal(runOver(run, NZ, at('2027-02-01T18:00:00')), true)
})
check('adding four makes it 8, and it can’t be added to again until the new four have started', () => {
  const two = { ...run, ...extendedRun(run) }
  assert.deepEqual([two.start_date, two.weeks, lastRunStart(two)], ['2027-01-06', 8, '2027-02-03'])
  assert.equal(canKeepGoing(two, NZ, at('2027-01-20T10:00:00')), false)
  assert.equal(canKeepGoing(two, NZ, at('2027-02-04T10:00:00')), true)
})
check('again and again: the first four drop off, the dates never skip, and only played weeks go', () => {
  let r = { ...run, ...extendedRun(run) }
  for (let i = 0; i < 6; i++) {
    const was = r, next = nextRunDates(r); r = { ...r, ...extendedRun(r) }
    assert.equal(r.weeks, 8); assert.deepEqual(seriesDates(r.start_date, r.weeks).slice(4), next)
    assert.ok(seriesDates(was.start_date, 4).every(d => d < lastRunStart(was)))
  }
})
check('an old run of 12 is offered after its ninth game and stays 12', () => {
  const old = { ...run, weeks: 12 }
  assert.equal(canKeepGoing(old, NZ, at('2027-02-10T10:00:00')), false)
  assert.equal(canKeepGoing(old, NZ, at('2027-03-04T10:00:00')), true)
  assert.deepEqual(extendedRun(old), { start_date: '2027-02-03', weeks: 12 })
})
check('a week taken when it was added reads Taken on the card, not Skipped', () => {
  const rows = weekRows({ ...run, ...extendedRun(run), duration_minutes: 90, clash_dates: ['2027-02-17'] }, [], NZ, at('2027-01-07T10:00:00'))
  assert.deepEqual([rows.length, rows[6].kind, rows[5].kind], [8, 'taken', 'skipped'])
})
console.log(`${pass} passed`)
