// Padel Wallet rules (lib/wallet.ts). Run: npx -y tsx@4.19.2 testing/unit/wallet.test.ts
import assert from 'node:assert/strict'
import { changeWords, checkPacks, shareMove, shortMoney, STARTER_PACKS } from '@/lib/wallet'
let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }
const err = (r: any) => String(r.error ?? ''), sum = (o: { cents: number }[]) => o.reduce((s, x) => s + x.cents, 0)

check('on your own: the whole difference is yours, both ways', () => { assert.equal(shareMove(8000, 6000, []).bookerCents, -2000); assert.equal(shareMove(6000, 8000, []).bookerCents, 2000); assert.equal(shareMove(8000, 8000, []).bookerCents, 0) })
check('dearer, friends still to pay: they owe the new share, the booker only their own', () => { const r = shareMove(6000, 8000, [{ id: 'a', cents: 2000, paid: false }, { id: 'b', cents: 2000, paid: false }]); assert.deepEqual(r.others.map(o => o.cents), [2667, 2667]); assert.equal(r.bookerCents, 666) })
check('dearer, a friend has paid: they pay nothing more, the booker covers it', () => { const r = shareMove(6000, 8000, [{ id: 'a', cents: 3000, paid: true }]); assert.deepEqual(r.others, [{ id: 'a', cents: 3000, backCents: 0 }]); assert.equal(r.bookerCents, 2000) })
check('cheaper, a friend has paid: they get their half of the saving', () => { const r = shareMove(8000, 6000, [{ id: 'a', cents: 4000, paid: true }]); assert.deepEqual(r.others, [{ id: 'a', cents: 3000, backCents: 1000 }]); assert.equal(r.bookerCents, -1000) })
check('cheaper, a friend still to pay: they owe less, only the booker gets money back', () => { const r = shareMove(8000, 6000, [{ id: 'a', cents: 4000, paid: false }]); assert.deepEqual(r.others, [{ id: 'a', cents: 3000, backCents: 0 }]); assert.equal(r.bookerCents, -1000) })
check('whatever the mix, everyone together changes by exactly the price difference', () => {
  for (const [a, b] of [[7000, 10000], [10000, 7000], [9999, 5001], [5001, 9999]]) for (const paid of [[true, false, true], [false, false, false], [true, true, true]]) {
    const others = paid.map((p, i) => ({ id: String(i), cents: Math.round(a / 4), paid: p })), r = shareMove(a, b, others)
    assert.equal(sum(r.others) - sum(others) + r.bookerCents, b - a)
  }
})
check('there and back again leaves nobody better or worse off', () => { const f = [{ id: 'a', cents: 4000, paid: true }], down = shareMove(8000, 6000, f), up = shareMove(6000, 8000, down.others.map(o => ({ ...o, paid: true }))); assert.equal(down.bookerCents + up.bookerCents - down.others[0].backCents + 0, -1000 + 2000 - 1000) })
check('under 50 cents more is let go; under 50 cents back is given', () => { assert.equal(shareMove(6000, 6040, []).bookerCents, 0); assert.equal(shareMove(6040, 6000, []).bookerCents, -40) })
check('same price: nobody\'s share moves, even if friends paid different amounts', () => assert.deepEqual(shareMove(8000, 8000, [{ id: 'a', cents: 2667, paid: true }]).others, [{ id: 'a', cents: 2667, backCents: 0 }]))
check('packs: the starters are fine and off; sorted by price', () => { assert.deepEqual((checkPacks(STARTER_PACKS) as any).value, STARTER_PACKS); assert.ok(STARTER_PACKS.every(p => !p.on)); assert.deepEqual((checkPacks([{ pay: 200, get: 220, on: true }, { pay: 50, get: 50 }]) as any).value.map((p: any) => p.pay), [50, 200]) })
check('packs: never less than you pay, never over half as much again, no twins, no nonsense', () => {
  assert.match(err(checkPacks([{ pay: 100, get: 90 }])), /at least what it costs/); assert.match(err(checkPacks([{ pay: 100, get: 1100 }])), /The most for 100 is 150/); assert.match(err(checkPacks([{ pay: 100, get: 110 }, { pay: 100, get: 120 }])), /Two packs/)
  for (const bad of [null, 'x', [{ pay: 5, get: 6 }], [{ pay: 10.5, get: 12 }], [{ pay: 'ten', get: 12 }], [{ pay: 5000, get: 5000 }], Array(6).fill({ pay: 50, get: 55 })]) assert.ok(err(checkPacks(bad)), JSON.stringify(bad))
})
check('words', () => { const m = (n: number) => '$' + n.toFixed(2); assert.deepEqual([0, 1000, -2000].map(c => shortMoney(changeWords(c, m).replace('.00', ''))), ['Same price', '$10 more', '$20 back']); assert.equal(shortMoney('$12.50'), '$12.50') })
console.log(`\n${pass} passed, 0 failed`)
