// Money adds up (lib/share-rules, lib/gift-cards): the shares of a court always total its price to the cent, covering
// unpaid shares costs what the friends would have paid, gift credit leaves a payable rest, and refunds add back up.
// Run: npx -y tsx@4.19.2 testing/unit/money.test.ts
import assert from 'node:assert/strict'
import { bookerShareCents, friendShareCents, coverCents } from '@/lib/share-rules'
import { giftBack, giftToApply, MIN_CARD_CENTS } from '@/lib/gift-cards'
let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }
const prices: number[] = []
for (let p = 10; p <= 250; p += 0.37) prices.push(Math.round(p * 100) / 100)
check('a split court: booker + friends = the court price, to the cent, for 1 to 4 people and any price', () => {
  for (const p of prices) for (let n = 1; n <= 4; n++) {
    const total = bookerShareCents(p, n) + friendShareCents(p, n) * (n - 1)
    assert.equal(total, Math.round(p * 100), `${p} split ${n}`)
    assert.ok(Math.abs(bookerShareCents(p, n) - friendShareCents(p, n)) <= n, `${p} split ${n}: shares within a few cents`)
  }
})
check('covering k unpaid shares costs exactly what those friends would have paid', () => {
  for (const p of prices) for (let n = 2; n <= 4; n++) for (let k = 1; k < n; k++)
    assert.equal(coverCents(p, n - 1, k), friendShareCents(p, n) * k, `${p} split ${n}, ${k} unpaid`)
})
check('gift credit + card = the price; the card part is never under 50c (or zero)', () => {
  for (const due of [100, 4999, 5000, 7050, 12000]) for (const bal of [0, 30, 4970, 5000, 9999, 20000]) {
    const g = giftToApply(bal, due), card = due - g
    assert.ok(g <= bal && g <= due && g >= 0)
    assert.ok(card === 0 || card >= MIN_CARD_CENTS, `due ${due} bal ${bal}: card ${card}`)
  }
})
check('a refunded half plus what is kept = what was used', () => {
  for (const used of [1, 99, 4500, 6001]) {
    assert.equal(giftBack(used, 'full'), used)
    assert.equal(giftBack(used, 'none'), 0)
    const back = giftBack(used, 'half'); assert.ok(back + (used - back) === used && Math.abs(back - used / 2) <= 0.5)
  }
})
console.log(`\n${pass} passed, 0 failed`)
