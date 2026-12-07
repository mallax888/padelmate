// Fee safety (lib/fee-changes.ts): only named emails can change fees; a rise needs 30 days' notice, a cut can start
// now; at most 10%; and what the club owner is told.
// Run: npx -y tsx@4.19.2 testing/unit/fee-changes.test.ts
import assert from 'node:assert/strict'
import { canChangeFees, earliestRise, noticeText, planFeeChange, platformAdminEmails } from '@/lib/fee-changes'
let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }
const cur = { percent: 3, fixed: 0 }, today = '2026-12-07'

check('only the emails named in the setting can change fees; none named means nobody', () => {
  const env = { PLATFORM_ADMIN_EMAILS: ' Me@PadelMate.nz , other@x.nz ,junk' }
  assert.deepEqual(platformAdminEmails(env), ['me@padelmate.nz', 'other@x.nz'])
  assert.equal(canChangeFees('me@padelmate.nz', env), true); assert.equal(canChangeFees('ME@padelmate.nz', env), true)
  assert.equal(canChangeFees('owner@club.nz', env), false); assert.equal(canChangeFees('me@padelmate.nz', {}), false); assert.equal(canChangeFees(null, env), false)
})
check('a rise needs 30 days notice; a cut can start today', () => {
  assert.equal(earliestRise(today), '2027-01-06')
  const early = planFeeChange({ current: cur, percent: 4, fixed: 0, startsOn: '2026-12-20', today })
  assert.equal(early.ok, false); assert.match((early as any).error, /30 days' notice\. The earliest it can start is 2027-01-06/)
  const ok = planFeeChange({ current: cur, percent: 4, fixed: 0, startsOn: '2027-01-06', today })
  assert.deepEqual(ok, { ok: true, fee: { percent: 4, fixed: 0 }, startsOn: '2027-01-06', rise: true, now: false })
  const cut = planFeeChange({ current: cur, percent: 2.5, fixed: 0, startsOn: today, today })
  assert.equal(cut.ok && cut.now && !cut.rise, true)
})
check('a new fixed amount counts as a rise, even with a lower percentage', () => {
  assert.equal(planFeeChange({ current: cur, percent: 2, fixed: 0.3, startsOn: today, today }).ok, false)
})
check('at most 10%, never the same fee, never a day in the past', () => {
  assert.match((planFeeChange({ current: cur, percent: 12, fixed: 0, startsOn: '2027-02-01', today }) as any).error, /between 0% and 10%/)
  assert.match((planFeeChange({ current: cur, percent: 3, fixed: 0, startsOn: '2027-02-01', today }) as any).error, /already/)
  assert.match((planFeeChange({ current: cur, percent: 2, fixed: 0, startsOn: '2026-12-01', today }) as any).error, /passed/)
})
check('the owner is told the old fee, the new fee and the day', () => {
  const n = noticeText({ club: 'Takapuna', from: cur, to: { percent: 4, fixed: 0 }, startsOn: '2027-01-06' })
  assert.match(n.title, /is changing/); assert.match(n.body, /goes from 3% to 4%/); assert.match(n.body, /6 January 2027/)
  assert.match(noticeText({ club: 'T', from: cur, to: { percent: 2, fixed: 0 }, startsOn: today }).title, /going down/)
})
console.log(`${pass} fee-changes checks passed`)
