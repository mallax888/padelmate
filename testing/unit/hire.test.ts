import assert from 'node:assert/strict'
import { addOrders, canAddHire, checkOrder, checkSettings, deskState, gearLine, hireOffered, hireTotal, racketsLeft, settingsFromRow, settingsSummary, NO_HIRE } from '../../lib/hire-rules'

const s = settingsFromRow({ enabled: true, racket_price: '5', racket_stock: 6, balls_price: 8 })
assert.deepEqual(s, { enabled: true, racketPrice: 5, racketStock: 6, ballsPrice: 8 })
assert.equal(hireOffered(s), true)
assert.equal(hireOffered(NO_HIRE), false)
assert.equal(hireOffered({ ...s, enabled: false }), false, 'switched off')
assert.equal(hireOffered({ enabled: true, racketPrice: 5, racketStock: 0, ballsPrice: null }), false, 'rackets with none in stock')
assert.equal(hireTotal(s, { rackets: 2, balls: 1 }), 18)

// An hour before the game is the last moment.
const start = Date.parse('2027-01-08T17:00:00+13:00')
assert.equal(canAddHire(start, start - 61 * 60_000), true)
assert.equal(canAddHire(start, start - 60 * 60_000), true)
assert.equal(canAddHire(start, start - 59 * 60_000), false)

assert.equal(racketsLeft(6, 4), 2)
assert.equal(racketsLeft(6, 9), 0)

const ok = checkOrder(s, { rackets: 2, balls: 1 }, 6)
assert.ok(ok.ok && ok.amount === 18 && ok.order.rackets === 2)
assert.match((checkOrder(s, { rackets: 0, balls: 0 }, 6) as any).error, /Add a racket/)
assert.match((checkOrder(s, { rackets: 3 }, 2) as any).error, /Only 2 hire rackets/)
assert.match((checkOrder(s, { rackets: 1 }, 0) as any).error, /All the hire rackets are taken/)
assert.match((checkOrder(s, { rackets: 9 }, 20) as any).error, /Up to 4/)
assert.match((checkOrder({ ...s, ballsPrice: null }, { balls: 1 }, 6) as any).error, /doesn’t sell balls/)
assert.match((checkOrder(NO_HIRE, { balls: 1 }, 6) as any).error, /isn’t hiring/)

assert.equal(gearLine({ rackets: 2, balls: 1 }), '2 rackets, 1 tube of balls')
assert.equal(gearLine({ rackets: 1, balls: 0 }), '1 racket')
assert.equal(gearLine({ rackets: 0, balls: 2 }), '2 tubes of balls')
assert.deepEqual(addOrders([{ rackets: 1, balls: 0 }, { rackets: 1, balls: 2 }]), { rackets: 2, balls: 2 })

assert.ok(checkSettings({ enabled: true, racketPrice: '5', racketStock: '6', ballsPrice: '' }).ok)
assert.match((checkSettings({ enabled: true }) as any).error, /Set a price/)
assert.match((checkSettings({ enabled: true, racketPrice: 5, racketStock: 0 }) as any).error, /how many rackets/)
assert.match((checkSettings({ racketPrice: -2 }) as any).error, /above 0/)
assert.ok(checkSettings({ enabled: false }).ok, 'off with nothing set is fine')

const money = (n: number) => `$${n.toFixed(2)}`
assert.deepEqual(settingsSummary(s, money), { value: 'On', sub: 'Rackets $5.00 · Balls $8.00' })
assert.equal(settingsSummary(NO_HIRE, money).value, 'Off')

assert.equal(deskState({ rackets: 2 }), 'todo')
assert.equal(deskState({ rackets: 2, handed_out_at: 'x' }), 'out')
assert.equal(deskState({ rackets: 2, handed_out_at: 'x', returned_at: 'y' }), 'done')
assert.equal(deskState({ rackets: 0, handed_out_at: 'x' }), 'done', 'balls are kept')
console.log('hire rules ok')
