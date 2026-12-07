// Unit checks for gift cards (lib/gift-cards.ts, and when a card is due to be emailed).
// Run: npx -y tsx@4.19.2 testing/unit/gift.test.ts
import assert from 'node:assert/strict'
import { addYears, christmasFor, giftBack, giftReport, giftToApply, newGiftCode, normalGiftCode, tidyEmail, validGiftAmount } from '@/lib/gift-cards'
import { giftDue } from '@/lib/gift-cards-server'

let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }

check('codes look like PM-7KQ4-2XNB and never use 0, 1, O, I or L', () => {
  for (let i = 0; i < 200; i++) {
    const c = newGiftCode(n => Uint8Array.from({ length: n }, () => Math.floor(Math.random() * 256)))
    assert.match(c, /^PM-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/)
  }
})
check('a typed code is tidied: lower case, spaces, no dashes, no PM', () => {
  assert.equal(normalGiftCode('pm-7kq4-2xnb'), 'PM-7KQ4-2XNB')
  assert.equal(normalGiftCode(' 7KQ4 2XNB '), 'PM-7KQ4-2XNB')
  assert.equal(normalGiftCode('PM7KQ42XNB'), 'PM-7KQ4-2XNB')
  assert.equal(normalGiftCode('PMAB CDEF'), 'PM-PMAB-CDEF') // a code that itself starts with PM
  assert.equal(normalGiftCode('PM-7KQ4'), null)
  assert.equal(normalGiftCode(42), null)
})
check('an email typed with a comma or spaces is fixed', () => {
  assert.equal(tidyEmail(' Jrc.Else@hotmail,com '), 'jrc.else@hotmail.com')
  assert.equal(tidyEmail('jo @ gmail . com'), 'jo@gmail.com')
  assert.equal(tidyEmail('jo@gmail,,com'), 'jo@gmail.com')
})

check('amounts: whole dollars from $5 to $1,000', () => {
  assert.equal(validGiftAmount(100), 100)
  assert.equal(validGiftAmount('75'), 75)
  assert.equal(validGiftAmount(4), null)
  assert.equal(validGiftAmount(1001), null)
  assert.equal(validGiftAmount(10.5), null)
  assert.equal(validGiftAmount('abc'), null)
})
check('a card lasts 3 years (29 Feb lands on 1 Mar)', () => {
  assert.equal(addYears('2026-12-02', 3), '2029-12-02')
  assert.equal(addYears('2028-02-29', 3), '2031-03-01')
})
check('gift credit comes off first; the rest is never under 50 cents', () => {
  assert.equal(giftToApply(10000, 12000), 10000) // $100 of a $120 court: pay $20
  assert.equal(giftToApply(15000, 12000), 12000) // covers it all
  assert.equal(giftToApply(12000, 12000), 12000)
  assert.equal(giftToApply(11980, 12000), 11950) // would leave 20c: leaves 50c instead
  assert.equal(giftToApply(0, 12000), 0)
  assert.equal(giftToApply(30, 60), 10)
  assert.equal(giftToApply(5000, 0), 0)
})
check('cancelling gives gift credit back by the club rule', () => {
  assert.equal(giftBack(6000, 'full'), 6000)
  assert.equal(giftBack(6001, 'half'), 3001)
  assert.equal(giftBack(6000, 'none'), 0)
})
check('Christmas: 1 to 25 December only', () => {
  assert.equal(christmasFor('2026-12-01'), '2026-12-25')
  assert.equal(christmasFor('2026-12-25'), '2026-12-25')
  assert.equal(christmasFor('2026-12-26'), null)
  assert.equal(christmasFor('2026-11-30'), null)
})
check('a card for Christmas morning goes out from 7 am at the club, not before', () => {
  const card = { send_on: '2026-12-25', venue_slug: 'auckland-takapuna' }
  // Auckland is UTC+13 in December: 7 am on the 25th is 18:00 UTC on the 24th.
  assert.equal(giftDue(card, Date.parse('2026-12-24T17:30:00Z')), false)
  assert.equal(giftDue(card, Date.parse('2026-12-24T18:00:00Z')), true)
  assert.equal(giftDue({ send_on: null, venue_slug: 'auckland-takapuna' }, Date.now()), true)
})
check('owner tiles: sold and used in the period, owed is what is left on cards not expired', () => {
  const cards = [
    { id: 'a', cents: 10000, paidOn: '2026-12-01', expiresOn: '2029-12-01' },
    { id: 'b', cents: 5000, paidOn: '2026-11-10', expiresOn: '2029-11-10' },
    { id: 'c', cents: 2500, paidOn: '2023-01-01', expiresOn: '2026-01-01' }, // expired: no longer owed
  ]
  const uses = [
    { cardId: 'a', cents: 3000, status: 'used', usedOn: '2026-12-02', bookingId: 'x' },
    { cardId: 'b', cents: 1000, status: 'used', usedOn: '2026-11-20', bookingId: 'y' },
    { cardId: 'a', cents: 500, status: 'held', usedOn: '2026-12-02', bookingId: 'z' },
    { cardId: 'b', cents: 800, status: 'released', usedOn: '2026-12-02', bookingId: 'w' },
  ]
  const r = giftReport(cards, uses, { from: '2026-12-01', to: '2026-12-31' }, '2026-12-02')
  assert.deepEqual(r, { soldCents: 10000, soldCount: 1, usedCents: 3000, usedBookings: 1, owedCents: 6500 + 4000 })
})
console.log(`\n${pass} gift checks passed`)
