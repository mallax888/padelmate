// Monthly fee statement (lib/fee-statement.ts): payments by the club's own month, PadelMate's and Stripe's fees, what
// reached the club, totals, and the CSV.
// Run: npx -y tsx@4.19.2 testing/unit/fee-statement.test.ts
import assert from 'node:assert/strict'
import { buildStatement, statementCsv } from '@/lib/fee-statement'
let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }
const rows = [
  { payment_intent: 'pi_aaaaaaaa11111111', created_at: '2026-11-30T11:30:00Z', paid_cents: 8000, app_fee_cents: 240, stripe_fee_cents: 236 }, // 1 Dec in Auckland
  { payment_intent: 'pi_bbbbbbbb22222222', created_at: '2026-12-10T02:00:00Z', paid_cents: 4500, app_fee_cents: 135, stripe_fee_cents: null },
  { payment_intent: 'pi_cccccccc33333333', created_at: '2026-11-29T02:00:00Z', paid_cents: 9000, app_fee_cents: 270, stripe_fee_cents: 260 }, // November
]
check('payments fall in the club\'s own month, oldest first', () => {
  const s = buildStatement(rows, '2026-12', 'Pacific/Auckland')
  assert.deepEqual(s.lines.map(l => l.day), ['2026-12-01', '2026-12-10'])
  assert.equal(s.lines[0].ref, '11111111')
})
check('totals: paid, our fee, Stripe fee, and what reached the club', () => {
  const s = buildStatement(rows, '2026-12', 'Pacific/Auckland')
  assert.deepEqual(s.totals, { paid: 12500, fee: 375, stripeFee: 236, toClub: 11889, payments: 2 })
  assert.equal(s.feeShare, 3)
})
check('the CSV has a heading, a row per payment and a total', () => {
  const csv = statementCsv(buildStatement(rows, '2026-12', 'Pacific/Auckland'), 'Takapuna, North')
  const lines = csv.trim().split('\n')
  assert.equal(lines[0], '"Takapuna, North fee statement",2026-12')
  assert.equal(lines[2], '2026-12-01,11111111,80.00,2.40,2.36,75.24')
  assert.equal(lines[3], '2026-12-10,22222222,45.00,1.35,,43.65')
  assert.equal(lines[4], 'Total,2 payments,125.00,3.75,2.36,118.89')
})
check('an empty month', () => { const s = buildStatement([], '2026-12', 'Pacific/Auckland'); assert.equal(s.totals.payments, 0); assert.equal(s.feeShare, null) })
console.log(`${pass} fee-statement checks passed`)
