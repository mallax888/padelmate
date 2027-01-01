// Unit checks for game chat rules (lib/chat.ts).
// Run: npx -y tsx@4.19.2 testing/unit/chat.test.ts
import assert from 'node:assert/strict'
import { phaseOf, cleanBody, shouldAlert, guestCanAsk, nextWeek, seenBy, everyoneIn, previewLine, chatType, chatIdFromType, ALERT_GAP_MS, MAX_LENGTH, updateText } from '@/lib/chat'

let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }
const H = 3600000, D = 24 * H
const start = Date.parse('2026-12-18T05:00:00Z'), end = start + 1.5 * H

check('a moved game says the day first; anything else is left alone', () => {
  assert.equal(updateText('Moved to Court 1, Sun, 3 Jan at 2:00 pm'), 'Moved to Sun 3 Jan at 2:00 pm, Court 1')
  assert.equal(updateText('Ben joined the game'), 'Ben joined the game')
})
check('phase: before, playing, after (a week), closed; cancelled is closed', () => {
  assert.equal(phaseOf(start, end, start - 1, false), 'before')
  assert.equal(phaseOf(start, end, start + H, false), 'playing')
  assert.equal(phaseOf(start, end, end + 6 * D, false), 'after')
  assert.equal(phaseOf(start, end, end + 7 * D, false), 'closed')
  assert.equal(phaseOf(start, end, start - D, true), 'closed')
})
check('messages: trimmed, blank lines squeezed, empty refused, long cut', () => {
  assert.equal(cleanBody('  hi  '), 'hi')
  assert.equal(cleanBody('a\n\n\n\nb'), 'a\n\nb')
  assert.equal(cleanBody('   \n '), null)
  assert.equal(cleanBody(42), null)
  assert.equal(cleanBody('x'.repeat(5000))!.length, MAX_LENGTH)
})
check('alerts: not when muted, not twice in 10 minutes, yes after', () => {
  const t = Date.parse('2026-12-18T04:00:00Z')
  assert.equal(shouldAlert(null, t), true)
  assert.equal(shouldAlert({ muted: true }, t), false)
  assert.equal(shouldAlert({ alerted_at: new Date(t - 60000).toISOString() }, t), false)
  assert.equal(shouldAlert({ alerted_at: new Date(t - ALERT_GAP_MS).toISOString() }, t), true)
})
check('guests: only an open public game with a spot, before it starts', () => {
  const open = { visibility: 'public', status: 'open', spots_total: 4, accepted: 3 }
  assert.equal(guestCanAsk(open, 'before'), true)
  assert.equal(guestCanAsk({ ...open, accepted: 4 }, 'before'), false)
  assert.equal(guestCanAsk({ ...open, visibility: 'private' }, 'before'), false)
  assert.equal(guestCanAsk({ ...open, status: 'full' }, 'before'), false)
  assert.equal(guestCanAsk(open, 'playing'), false)
  assert.equal(guestCanAsk(null, 'before'), false)
})
check('rematch: same time a week later, across a month end', () => {
  assert.deepEqual(nextWeek('2026-12-28', '18:00:00'), { date: '2027-01-04', at: '18:00' })
  assert.deepEqual(nextWeek('2026-02-25', '07:30:00'), { date: '2026-03-04', at: '07:30' })
})
check('everyone in: every player said yes, and more than one player', () => {
  assert.equal(everyoneIn(['a', 'b'], [{ user_id: 'a', yes: true }, { user_id: 'b', yes: true }]), true)
  assert.equal(everyoneIn(['a', 'b'], [{ user_id: 'a', yes: true }, { user_id: 'b', yes: false }]), false)
  assert.equal(everyoneIn(['a', 'b', 'c'], [{ user_id: 'a', yes: true }, { user_id: 'b', yes: true }]), false)
  assert.equal(everyoneIn(['a'], [{ user_id: 'a', yes: true }]), false)
})
check('seen by: counts the others who read up to the message', () => {
  const at = Date.parse('2026-12-18T04:00:00Z')
  assert.equal(seenBy(at, [{ last_read_at: '2026-12-18T04:00:01Z' }, { last_read_at: '2026-12-18T03:59:00Z' }, {}]), 1)
})
check('bell: short preview line, and the type carries the game', () => {
  assert.equal(previewLine('Sam', 'Running   5 late'), 'Sam: Running 5 late')
  assert.ok(previewLine('Sam', 'x'.repeat(200)).endsWith('…'))
  assert.equal(chatIdFromType(chatType('abc')), 'abc')
  assert.equal(chatIdFromType('split_paid'), null)
})
console.log(`\n${pass} passed, 0 failed`)
