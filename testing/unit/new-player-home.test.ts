import assert from 'node:assert/strict'
import { freeSlotsLeft, freeLine, fitsCount, gamesLine, tournamentLine } from '../../lib/new-player-home'

const day = { open: '07:00', close: '22:00' }
// 2 courts, from 17:10 (next whole hour 18:00): 18,19,20,21 → 4 slots each = 8, minus bookings.
assert.equal(freeSlotsLeft(['a', 'b'], [], day, 17 * 60 + 10), 8)
assert.equal(freeSlotsLeft(['a', 'b'], [{ court_id: 'a', start_time: '18:00', duration_minutes: 90 }], day, 17 * 60 + 10), 6, '18:00-19:30 takes 18 and 19 on court a')
assert.equal(freeSlotsLeft(['a'], [], day, 21 * 60 + 30), 0, 'after the last start')
assert.equal(freeSlotsLeft(['a'], [], null, 600), 0, 'closed today')
assert.equal(freeSlotsLeft(['a'], [], day, 5 * 60), 15, 'before opening: every hour')
assert.equal(freeLine(4, 6, false), '4 courts · 6 free slots left today')
assert.equal(freeLine(1, 1, false), '1 court · 1 free slot left today')
assert.equal(freeLine(4, 0, false), '4 courts · full for the rest of today')
assert.equal(freeLine(4, 0, true), '4 courts · closed today, book for another day')
const g = (min: number, max: number, spots = 2, mine = false) => ({ skill_min: min, skill_max: max, spotsLeft: spots, mine })
assert.equal(fitsCount([g(2, 3), g(4, 5), g(2, 3, 0), g(2, 3, 2, true)], 2.5), 1)
assert.equal(fitsCount([g(2, 3), g(4, 5)], null), 2, 'no level yet: all open games')
assert.equal(gamesLine(0), 'Start one and we\u2019ll find players')
assert.equal(gamesLine(3), '3 open games fit your level')
assert.equal(tournamentLine(null), 'Americanos, round robins and more')
assert.equal(tournamentLine({ name: 'Sunday Americano', spotsLeft: 5 }), 'Sunday Americano · 5 spots left')
assert.equal(tournamentLine({ name: 'Cup', spotsLeft: 0 }), 'Cup · waiting list')
console.log('new player home: all passed')
