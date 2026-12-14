// Unit checks for profile badges and levels (lib/badges.ts, lib/levels.ts).
// Run: npx -y tsx@4.19.2 testing/unit/badges.test.ts
import assert from 'node:assert/strict'
import { badgesFor, type PlayedGame } from '@/lib/badges'
import { levelFor, nextLevel } from '@/lib/levels'

let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }
const day = (n: number) => new Date(Date.parse('2026-01-05T12:00:00Z') + n * 86400000).toISOString().slice(0, 10) // a Monday
const game = (n: number, extra: Partial<PlayedGame> = {}): PlayedGame => ({ date: day(n), start: '18:00', venue: 'a', others: [], ...extra })
const get = (g: PlayedGame[], k: string, win: string | null = null) => badgesFor(g, win).find(b => b.key === k)!

check('levels: Bronze 5, Silver 15, Gold 50, Platinum 100', () => {
  assert.equal(levelFor(4), null); assert.equal(levelFor(5)?.name, 'Bronze'); assert.equal(levelFor(15)?.name, 'Silver')
  assert.equal(levelFor(49)?.name, 'Silver'); assert.equal(levelFor(50)?.name, 'Gold'); assert.equal(levelFor(250)?.name, 'Platinum')
  assert.equal(nextLevel(20)?.name, 'Gold'); assert.equal(nextLevel(100), null)
})
check('game counts: earned on the day of the Nth game, otherwise how many to go', () => {
  const g = Array.from({ length: 12 }, (_, i) => game(i))
  assert.equal(get(g, 'first').earnedOn, day(0)); assert.equal(get(g, 'ten').earnedOn, day(9))
  assert.equal(get(g, 'fifty').earnedOn, null); assert.equal(get(g, 'fifty').progress, '38 games to go')
  assert.equal(get([], 'first').progress, '1 game to go')
})
check('first win comes from confirmed matches', () => {
  assert.equal(get([], 'win').earnedOn, null); assert.equal(get([], 'win', '2026-02-01').earnedOn, '2026-02-01')
})
check('early bird: 5 games starting before 8am', () => {
  const g = [0, 1, 2, 3].map(n => game(n, { start: '07:00' }))
  assert.equal(get(g, 'early').earnedOn, null); assert.match(get(g, 'early').progress, /4 so far/)
  assert.equal(get([...g, game(5, { start: '08:00' })], 'early').earnedOn, null)
  assert.equal(get([...g, game(6, { start: '06:30' })], 'early').earnedOn, day(6))
})
check('social: 10 different people; explorer: 3 clubs', () => {
  const g = [game(0, { others: ['a', 'b', 'c'] }), game(1, { others: ['a', 'd', 'e', 'f'] }), game(2, { others: ['g', 'h', 'i'] }), game(3, { others: ['j'] })]
  assert.equal(get(g, 'social').earnedOn, day(3))
  assert.equal(get([game(0, { venue: 'x' }), game(1, { venue: 'x' }), game(2, { venue: 'y' })], 'explorer').earnedOn, null)
  assert.equal(get([game(0, { venue: 'x' }), game(1, { venue: 'y' }), game(9, { venue: 'z' })], 'explorer').earnedOn, day(9))
})
check('regular: a game in 4 weeks in a row (a gap starts again)', () => {
  assert.equal(get([game(0), game(7), game(14), game(21)], 'regular').earnedOn, day(21))
  assert.equal(get([game(0), game(7), game(21), game(28)], 'regular').earnedOn, null)
  assert.equal(get([game(0), game(1), game(7), game(14), game(22)], 'regular').earnedOn, day(22))
})
console.log(`\n${pass} passed, 0 failed`)
