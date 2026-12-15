// Unit checks for league rules (lib/leagues.ts).
// Run: npx -y tsx@4.19.2 testing/unit/leagues.test.ts
import assert from 'node:assert/strict'
import { roundRobin, divisionsByLevel, nights, slotsOf, endOf, place, standings, drawAfter, roundsFor } from '@/lib/leagues'

let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }

check('round robin: everyone plays everyone exactly once, nobody twice in a round', () => {
  for (const n of [2, 3, 4, 5, 6, 7, 8]) {
    const teams = Array.from({ length: n }, (_, i) => 't' + i)
    const rounds = roundRobin(teams)
    assert.equal(rounds.length, roundsFor(n))
    const seen = new Set<string>()
    for (const r of rounds) {
      const inRound = r.flat(); assert.equal(new Set(inRound).size, inRound.length)
      for (const [a, b] of r) { const k = [a, b].sort().join('-'); assert.ok(!seen.has(k), k); seen.add(k) }
    }
    assert.equal(seen.size, (n * (n - 1)) / 2)
  }
})
check('divisions: strongest together, a short last division joins the one above', () => {
  const t = (l: number) => ({ level: l })
  assert.deepEqual(divisionsByLevel([t(1), t(5), t(3), t(4), t(2), t(6)], 3).map(d => d.map(x => x.level)), [[6, 5, 4], [3, 2, 1]])
  assert.deepEqual(divisionsByLevel([1, 2, 3, 4, 5, 6, 7, 8].map(t), 6).map(d => d.length), [8])
  assert.deepEqual(divisionsByLevel([1, 2, 3, 4, 5, 6, 7, 8, 9].map(t), 6).map(d => d.length), [6, 3])
})
check('nights: first league night on or after the start, then weekly', () => {
  assert.deepEqual(nights('2027-01-06', 4, 3), ['2027-01-07', '2027-01-14', '2027-01-21']) // a Wednesday start, Thursday nights
  assert.deepEqual(nights('2027-01-07', 4, 1), ['2027-01-07'])
})
check('slots: back to back, last one finishing by the end', () => {
  assert.deepEqual(slotsOf('18:00', '21:00', 90), ['18:00:00', '19:30:00'])
  assert.deepEqual(slotsOf('18:00:00', '20:59:00', 90), ['18:00:00'])
  assert.equal(endOf('19:30:00', 90), '21:00:00')
})
check('place: fills free courts and times, says when a night is too full', () => {
  const r = place([[{ id: 'a' }, { id: 'b' }, { id: 'c' }]], ['2027-01-07'], ['18:00:00', '19:30:00'], ['c1', 'c2'], (_d, c, s) => c === 'c1' && s === '18:00:00')
  assert.ok(r.ok)
  if (r.ok) assert.deepEqual(r.placed.map(p => `${p.court}@${p.start}`), ['c2@18:00:00', 'c1@19:30:00', 'c2@19:30:00'])
  const full = place([[{ id: 'a' }, { id: 'b' }]], ['2027-01-07'], ['18:00:00'], ['c1'], () => false)
  assert.deepEqual(full, { ok: false, date: '2027-01-07', need: 2, room: 1 })
})
check('table: 3 a win, 1 a draw; points then wins', () => {
  const rows = standings(['A', 'B', 'C'], [{ team1: 'A', team2: 'B', winner: '1' }, { team1: 'B', team2: 'C', winner: 'draw' }, { team1: 'C', team2: 'A', winner: null }])
  assert.deepEqual(rows.map(r => `${r.team}${r.pts}/${r.p}`), ['A3/1', 'B1/2', 'C1/1'])
})
check('draw after: the Monday after the match', () => {
  assert.equal(drawAfter('2027-01-07'), '2027-01-11') // Thursday -> Monday
  assert.equal(drawAfter('2027-01-10'), '2027-01-11') // Sunday -> next day
})
console.log(`\n${pass} passed, 0 failed`)
