import assert from 'node:assert/strict'
import { reminderDue, reminderPush, gapWords, clockState } from '../../lib/game-reminder'

const M = 60_000, now = Date.parse('2027-02-28T05:00:00Z'), day = now - 24 * 60 * M
const at = (mins: number, createdMs: number | null = day) => reminderDue({ startMs: now + mins * M, createdMs, nowMs: now })
assert.equal(at(136), null); assert.equal(at(135), 'on-time'); assert.equal(at(120), 'on-time'); assert.equal(at(105), 'on-time')
// The clock was late: still told, up to half an hour before. Not if they only just booked it.
assert.equal(at(104), 'late'); assert.equal(at(30), 'late'); assert.equal(at(29), null); assert.equal(at(-5), null)
assert.equal(at(80, now - 2 * M), null); assert.equal(at(80, null), null)
// Every 15 minutes there is always a run inside the on-time slot.
for (let off = 0; off < 15; off++) assert.ok(Array.from({ length: 20 }, (_, i) => at(off + i * 15)).includes('on-time'))

const p = (o: any) => reminderPush({ late: false, court: 'Court 1', time: '7:00 pm', others: [], owes: null, ...o })
assert.deepEqual(p({}), { title: 'Court time in 2 hours', body: 'Court 1 at 7:00 pm. See you there!' })
assert.equal(p({ others: ['Ben', 'Cara', 'Jo'] }).body, 'Court 1 at 7:00 pm with Ben, Cara and Jo. See you there!')
assert.equal(p({ others: ['Ben'], owes: '$12.50' }).body, 'Court 1 at 7:00 pm with Ben. Your $12.50 share is still to pay.')
assert.equal(p({ late: true }).title, 'Court time at 7:00 pm')

assert.equal(gapWords(75), '75 minutes'); assert.equal(gapWords(418), '7 hours'); assert.equal(gapWords(4320), '3 days')
assert.equal(clockState(null, now).state, 'warn')
assert.deepEqual(clockState(now - 4 * M, now), { state: 'on', detail: 'On time. Last ran 4 minutes ago.' })
assert.deepEqual(clockState(now - 418 * M, now), { state: 'warn', detail: 'Running late. Last ran 7 hours ago.' })
console.log('game-reminder ok')
