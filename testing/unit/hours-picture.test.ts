// A club's hours as a picture, and the three ways of setting them. Run: npx -y tsx@4.19.2 testing/unit/hours-picture.test.ts
import assert from 'node:assert/strict'
import { hoursMode, hoursPicture, intoMode } from '@/lib/hours-picture'
let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }
const h = { open: '07:00', close: '22:00' }, s = { open: '08:00', close: '20:00' }
const every = { mon: h, tue: h, wed: h, thu: h, fri: h, sat: h, sun: h }, weekend = { ...every, sat: s, sun: s }, each = { ...every, wed: s }

check('it knows which way the hours were set', () => assert.deepEqual([every, weekend, each].map(hoursMode), ['every', 'weekend', 'each']))
check('equal hours in separate objects still count as the same', () => assert.equal(hoursMode({ ...every, tue: { ...h } }), 'every'))
check('a closed weekend is "weekend differs"', () => assert.equal(hoursMode({ ...every, sat: null, sun: null }), 'weekend'))
check('going to "every day" uses Monday; to "weekend" keeps Saturday', () => {
  assert.deepEqual(intoMode(weekend, 'every').sat, h); assert.deepEqual(intoMode(weekend, 'weekend').sun, s); assert.deepEqual(intoMode(each, 'each'), each)
})
check('a closed Monday does not close the whole week', () => assert.deepEqual(intoMode({ ...every, mon: null }, 'every').mon, h))
check('peak is 5 to 9 pm on weekdays and all weekend', () => {
  const { from, to, rows } = hoursPicture(every, true)
  assert.deepEqual([from, to, rows.map(r => r.label)], [420, 1320, ['Mon–Fri', 'Sat–Sun']])
  assert.deepEqual(rows[0].parts, [{ from: 420, to: 1020, kind: 'open' }, { from: 1020, to: 1260, kind: 'peak' }, { from: 1260, to: 1320, kind: 'open' }])
  assert.deepEqual(rows[1].parts, [{ from: 420, to: 1320, kind: 'peak' }])
})
check('no peak price, no peak colour', () => assert.ok(hoursPicture(every, false).rows.every(r => r.parts.every(p => p.kind === 'open'))))
check('shorter days show closed at each end', () => assert.deepEqual(hoursPicture(weekend, true).rows[1].parts.map(p => p.kind), ['closed', 'peak', 'closed']))
check('a different Wednesday gets its own bar', () => assert.deepEqual(hoursPicture(each, true).rows.map(r => r.label), ['Mon–Tue', 'Wed', 'Thu–Fri', 'Sat–Sun']))
console.log(`\n${pass} passed, 0 failed`)
