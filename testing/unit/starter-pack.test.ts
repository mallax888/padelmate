import assert from 'node:assert/strict'
import { firstWeek, launchMessage, hoursLine, moneyExample, progressLine, isStepKey, CHANNELS } from '../../lib/starter-pack'
import { defaultWeek } from '../../lib/venue-hours'

let n = 0
const t = (name: string, f: () => void) => { f(); n++; console.log('ok', name) }

t('five steps over the first week, in order', () => {
  const w = firstWeek({ owner: true, auto: {}, ticked: {} })
  assert.deepEqual(w.map(s => s.day), [1, 2, 3, 5, 7]); assert.equal(w.every(s => !s.done), true)
})
t('a step is done when the data shows it or someone ticked it', () => {
  const w = firstWeek({ owner: true, auto: { 'open-play': true }, ticked: { message: true } })
  assert.equal(w.find(s => s.key === 'open-play')!.done, true); assert.equal(w.find(s => s.key === 'open-play')!.auto, true)
  assert.equal(w.find(s => s.key === 'message')!.done, true); assert.equal(w.find(s => s.key === 'message')!.auto, false)
})
t('managers are pointed at Today, owners at Money and Ideas', () => {
  assert.equal(firstWeek({ owner: false, auto: {}, ticked: {} }).find(s => s.key === 'week')!.href, '/admin/today')
  assert.equal(firstWeek({ owner: true, auto: {}, ticked: {} }).find(s => s.key === 'offer')!.href, '/admin/suggestions')
})
t('every launch message carries the club and its link', () => {
  for (const c of CHANNELS) { const m = launchMessage(c.key, { club: 'Pacific Padel', link: 'https://x.nz/c/p' }); assert.match(m, /Pacific Padel/); assert.match(m, /x\.nz\/c\/p|Link in bio/) }
  assert.ok(launchMessage('text', { club: 'P', link: 'https://x.nz/c/p' }).length < 160)
})
t('hours line: same every day, or a pointer', () => {
  assert.equal(hoursLine(defaultWeek()), 'Open 7am – 10pm every day')
  assert.equal(hoursLine({ ...defaultWeek(), sun: null }), 'Opening hours are in the app')
})
t('money example adds up', () => {
  const m = moneyExample({ paidCents: 8000, fee: { percent: 3, fixed: 0 }, currency: 'nzd' })
  assert.equal(m.fee, 240); assert.equal(m.stripe, 246); assert.equal(m.toClub, 8000 - 240 - 246)
})
t('progress words', () => { assert.match(progressLine(0, 5), /Five/); assert.match(progressLine(5, 5), /All done/); assert.equal(isStepKey('poster'), true); assert.equal(isStepKey('x'), false) })
console.log(`${n} passed`)
