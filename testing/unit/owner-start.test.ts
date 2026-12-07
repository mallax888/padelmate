import assert from 'node:assert/strict'
import { ownerStart, modeForRunBy, isRunBy, needsManager, type StartFacts } from '../../lib/owner-start'

const base: StartFacts = { runBy: null, bankOn: true, bankDone: false, managers: 0, invites: 0, managerName: null, courts: 0, hoursSet: false, firstBooking: false }
let n = 0
const t = (name: string, f: () => void) => { f(); n++; console.log('ok', name) }

t('a brand-new owner has three small jobs: answer, bank, manager', () => {
  const p = ownerStart(base)
  assert.deepEqual(p.yours.map(s => s.key), ['run-by', 'bank', 'manager'])
  assert.equal(p.yoursDone, false)
})
t('an owner who runs the desk is not asked to invite a manager, and opens on Today', () => {
  const p = ownerStart({ ...base, runBy: 'me' })
  assert.deepEqual(p.yours.map(s => s.key), ['run-by', 'bank'])
  assert.equal(modeForRunBy('me'), 'manager'); assert.equal(modeForRunBy('manager'), 'owner'); assert.equal(modeForRunBy(null), 'owner')
  assert.equal(needsManager('both'), true)
})
t('an invite waiting counts as done for the owner', () => {
  const p = ownerStart({ ...base, runBy: 'manager', bankDone: true, invites: 1 })
  assert.equal(p.yoursDone, true)
  assert.equal(p.yours.find(s => s.key === 'manager')!.waiting, true)
})
t("the manager's part is named after them once they join", () => {
  const p = ownerStart({ ...base, runBy: 'manager', bankDone: true, managers: 1, managerName: 'Sam', courts: 4 })
  assert.equal(p.theirsTitle, 'Sam is setting up')
  assert.equal(p.theirs[0].done, true); assert.match(p.theirs[0].sub, /4 courts/)
  assert.equal(p.allDone, false)
})
t('with payouts switched off, the bank step is left out', () => {
  assert.equal(ownerStart({ ...base, bankOn: false }).yours.some(s => s.key === 'bank'), false)
})
t('all done when every step is', () => {
  assert.equal(ownerStart({ ...base, runBy: 'both', bankDone: true, managers: 1, courts: 2, hoursSet: true, firstBooking: true }).allDone, true)
})
t('only the three answers are accepted', () => { assert.equal(isRunBy('me'), true); assert.equal(isRunBy('owner'), false); assert.equal(isRunBy(null), false) })
console.log(`${n} passed`)
