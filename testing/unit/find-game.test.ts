// Unit checks for Find me a game rules (lib/find-game.ts).
// Run: npx -y tsx@4.19.2 testing/unit/find-game.test.ts
import assert from 'node:assert/strict'
import { cleanSlots, bestFour, findGroups, firstFreeStart, alsoLooking, holdUntil, slotLabel, LEVEL_GAP, type Req } from '@/lib/find-game'

let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }
const req = (id: string, level: number, slots: [string, any][] = [], o: Partial<Req> = {}): Req => ({
  id, userId: 'u' + id, level, kind: 'friendly', venues: ['tak'], slots: slots.map(([date, part]) => ({ date, part })), createdAt: `2026-12-18T0${id.length > 1 ? 9 : Number(id) % 10}:00:00Z`, ...o,
})

check('slots: bad, past and repeated times are dropped; soonest first', () => {
  const s = cleanSlots([{ date: '2026-12-20', part: 'evening' }, { date: '2026-12-17', part: 'morning' }, { date: '2026-12-19', part: 'morning' }, { date: '2026-12-19', part: 'morning' }, { date: 'x', part: 'morning' }, { date: '2026-12-19', part: 'night' }], '2026-12-18')
  assert.deepEqual(s, [{ date: '2026-12-19', part: 'morning' }, { date: '2026-12-20', part: 'evening' }])
})

check('four at the same time and club, levels close: one game', () => {
  const g = findGroups([1, 2, 3, 4].map(i => req(String(i), 3 + i * 0.1, [['2026-12-19', 'morning']])))
  assert.equal(g.length, 1); assert.equal(g[0].players.length, 4); assert.equal(g[0].part, 'morning')
})

check('three is not a game', () => {
  assert.equal(findGroups([1, 2, 3].map(i => req(String(i), 3, [['2026-12-19', 'morning']]))).length, 0)
})

check('levels too far apart do not make a game', () => {
  const g = findGroups([req('1', 2), req('2', 2.2), req('3', 2.4), req('4', 2 + LEVEL_GAP + 0.5)].map(r => ({ ...r, slots: [{ date: '2026-12-19', part: 'morning' as const }] })))
  assert.equal(g.length, 0)
})

check('the four with close levels are picked out of a wider group, longest waiting first', () => {
  const pool = [req('1', 1.0, []), req('2', 3.0, []), req('3', 3.2, []), req('4', 3.4, []), req('5', 3.5, []), req('6', 5.5, [])]
  const four = bestFour(pool)!
  assert.deepEqual(four.map(r => r.id).sort(), ['2', '3', '4', '5'])
})

check('friendly and competitive never mix; different clubs never mix', () => {
  const a = [1, 2].map(i => req(String(i), 3, [['2026-12-19', 'morning']]))
  const b = [3, 4].map(i => req(String(i), 3, [['2026-12-19', 'morning']], { kind: 'competitive' }))
  assert.equal(findGroups([...a, ...b]).length, 0)
  const c = [3, 4].map(i => req(String(i), 3, [['2026-12-19', 'morning']], { venues: ['alb'] }))
  assert.equal(findGroups([...a, ...c]).length, 0)
})

check('soonest shared time wins, and nobody is in two games', () => {
  const r = [1, 2, 3, 4].map(i => req(String(i), 3, [['2026-12-21', 'evening'], ['2026-12-19', 'afternoon']]))
  const g = findGroups(r)
  assert.equal(g.length, 1); assert.equal(g[0].date, '2026-12-19'); assert.equal(g[0].part, 'afternoon')
})

check('a time with no court is skipped and the next one tried', () => {
  const r = [1, 2, 3, 4].map(i => req(String(i), 3, [['2026-12-19', 'afternoon'], ['2026-12-21', 'evening']]))
  const g = findGroups(r, new Set(['tak|2026-12-19|afternoon|friendly']))
  assert.equal(g[0].date, '2026-12-21')
})

check('court: a free 90-minute start nearest a sociable time, inside the part of the day and the club hours', () => {
  assert.deepEqual(firstFreeStart({ part: 'morning', courts: ['c1'], busy: () => false, open: '07:00', close: '22:00', earliest: 0 }), { court: 'c1', start: '09:30', end: '11:00' }, 'morning sweet spot')
  assert.deepEqual(firstFreeStart({ part: 'evening', courts: ['c1'], busy: () => false, open: '07:00', close: '22:00', earliest: 0 }), { court: 'c1', start: '18:30', end: '20:00' }, 'evening sweet spot')
  const busy = (c: string, s: string) => c === 'c1' && s < '10:00'
  assert.deepEqual(firstFreeStart({ part: 'morning', courts: ['c1'], busy, open: '07:00', close: '22:00', earliest: 0 }), { court: 'c1', start: '10:00', end: '11:30' }, 'next nearest when 9:30 is taken')
  assert.deepEqual(firstFreeStart({ part: 'morning', courts: ['c1', 'c2'], busy, open: '08:00', close: '22:00', earliest: 0 }), { court: 'c2', start: '09:30', end: '11:00' }, 'another court at the sweet spot')
  assert.equal(firstFreeStart({ part: 'evening', courts: ['c1'], busy: () => false, open: '07:00', close: '18:00', earliest: 0 }), null, 'club shuts before a game fits')
  assert.equal(firstFreeStart({ part: 'morning', courts: ['c1'], busy: () => false, open: '07:00', close: '22:00', earliest: 11 * 60 }), null, 'too late today')
  assert.equal(firstFreeStart({ part: 'morning', courts: ['c1'], busy: () => false, open: null, close: null, earliest: 0 }), null, 'closed that day')
})

check('also looking: same type, close level, shared club and time', () => {
  const me = req('1', 3, [['2026-12-19', 'morning']])
  const others = [req('2', 3.5, [['2026-12-19', 'morning']]), req('3', 3, [['2026-12-19', 'evening']]), req('4', 5, [['2026-12-19', 'morning']]), req('5', 3, [['2026-12-19', 'morning']], { kind: 'competitive' })]
  assert.equal(alsoLooking(me, others), 1)
})

check('hold: two hours, but never later than an hour before the game', () => {
  const now = Date.UTC(2026, 11, 18, 0, 0)
  assert.equal(holdUntil(now, now + 10 * 3600_000), now + 2 * 3600_000)
  assert.equal(holdUntil(now, now + 2.5 * 3600_000), now + 1.5 * 3600_000)
})

check('labels: tonight, tomorrow, then the day', () => {
  assert.equal(slotLabel({ date: '2026-12-18', part: 'evening' }, '2026-12-18', '2026-12-19'), 'Tonight')
  assert.equal(slotLabel({ date: '2026-12-19', part: 'morning' }, '2026-12-18', '2026-12-19'), 'Tomorrow morning')
  assert.equal(slotLabel({ date: '2026-12-21', part: 'afternoon' }, '2026-12-18', '2026-12-19'), 'Mon afternoon')
})

console.log(`${pass} passed, 0 failed`)
