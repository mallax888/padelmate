// Where a game can move to (lib/free-spots.ts). Run: npx -y tsx@4.19.2 testing/unit/free-spots.test.ts
import assert from 'node:assert/strict'
import { freeSpots, shiftLabel } from '@/lib/free-spots'
let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }
const h = { open: '07:00', close: '22:00' }, week = { mon: h, tue: h, wed: h, thu: h, fri: h, sat: h, sun: null }
const b = (id: string, court_id: string, from: string, to: string, status = 'confirmed', date = '2026-12-30') => ({ id, court_id, date, start_time: from + ':00', end_time: to + ':00', status })
const game = b('g', 'c1', '09:00', '10:30')
const run = (o: any = {}) => freeSpots({ courtIds: ['c1', 'c2', 'c3'], bookings: [game], week, date: '2026-12-30', minutes: 90, moving: game, today: '2026-12-29', nowMin: 600, ...o })
const at = (rows: ReturnType<typeof run>, t: number) => rows.find(r => r.start === t)?.free

check('every half hour from opening to the last start that fits', () => { const r = run(); assert.equal(r[0].start, 420); assert.equal(r[r.length - 1].start, 1230); assert.equal(r.length, 28) })
check('its own court at its own time is not a move, but a bit later on it is', () => { assert.deepEqual(at(run(), 540), ['c2', 'c3']); assert.deepEqual(at(run(), 570), ['c1', 'c2', 'c3']) })
check('a court is free only when the whole game fits, and back to back is fine', () => { const r = run({ bookings: [game, b('x', 'c2', '11:00', '12:00')] }); assert.deepEqual(at(r, 570), ['c1', 'c2', 'c3']); assert.deepEqual(at(r, 600), ['c1', 'c3']); assert.deepEqual(at(r, 720), ['c1', 'c2', 'c3']) })
check('blocked and unpaid time is taken; cancelled is not', () => { const r = run({ bookings: [game, b('x', 'c2', '09:00', '10:00', 'blocked'), b('y', 'c3', '09:00', '10:00', 'pending')] }); assert.deepEqual(at(r, 540), []); assert.deepEqual(at(run({ bookings: [game, b('x', 'c2', '09:00', '10:00', 'cancelled')] }), 540), ['c2', 'c3']) })
check('a booking that ends at midnight takes the evening', () => assert.deepEqual(at(run({ bookings: [game, b('x', 'c2', '20:00', '00:00')] }), 1200), ['c1', 'c3']))
check('another day: its own court counts, closed days and past days have nothing', () => { assert.deepEqual(at(run({ date: '2026-12-31' }), 540), ['c1', 'c2', 'c3']); assert.deepEqual(run({ date: '2027-01-03' }), []); assert.deepEqual(run({ date: '2026-12-28' }), []) })
check('today: only what is still to come, plus its own time so a game that has begun can change court', () => assert.deepEqual(run({ today: '2026-12-30', nowMin: 560 }).slice(0, 2).map(r => r.start), [540, 570]))
check('a game that starts at quarter past keeps its own time', () => { const g = b('g', 'c1', '09:15', '10:45'); assert.deepEqual(at(run({ moving: g, bookings: [g] }), 555), ['c2', 'c3']) })
check('how far it moves, in words', () => assert.deepEqual([540, 570, 600, 630, 660, 510, 555].map(t => shiftLabel(t, 540)), ['Same time', '30 min later', '1 hour later', '1.5 hours later', '2 hours later', '30 min earlier', '15 min later']))
console.log(`\n${pass} passed, 0 failed`)
