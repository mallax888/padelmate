// "How do I…?": the right jobs for each person, search by any word, and every button it names is still in the app.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { ALL_JOBS, GROUPS, buttonNames, findJobs, jobHref, jobsFor } from '../../lib/guide'

// ── Every button name (and what the pictures show) is on a screen somewhere in the app
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(join(d, e.name)) : /\.tsx$/.test(e.name) ? [join(d, e.name)] : [])
const plain = (s: string) => s.replace(/&apos;|&rsquo;|\\u2019|’|\\'/g, "'").replace(/&amp;/g, '&')
const app = plain([...files('app'), ...files('components')].filter(f => !f.includes('/guide/')).map(f => readFileSync(f, 'utf8')).join('\n'))
for (const j of ALL_JOBS) {
  const said = j.steps.flatMap(s => [...buttonNames(s.text), ...buttonNames(s.note ?? '')])
  for (const s of j.steps) if (s.pic) said.push(...('button' in s.pic ? [s.pic.button] : []), ...(s.pic.kind === 'switch' ? [s.pic.title] : []), ...(s.pic.kind === 'fields' ? s.pic.fields.map(f => f[0]) : []), ...(s.pic.kind === 'tile' ? [s.pic.label, s.pic.action] : []))
  for (const name of said) assert.ok(new RegExp(`[>'"\`]\\s*${plain(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b|>\\s*${plain(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(app), `${j.id}: no button called "${name}" in the app any more`)
  assert.ok((j.steps.map(s => s.text + (s.note ?? '')).join('').match(/\*/g) ?? []).length % 2 === 0, `${j.id}: an odd star`)
  assert.ok(j.steps.length >= 2 && j.steps.length <= 4 && GROUPS.includes(j.group), j.id)
}
assert.equal(new Set(ALL_JOBS.map(j => j.id)).size, ALL_JOBS.length, 'no two answers share an address')

// ── Who sees what
const manager = jobsFor('manager', true), noMoney = jobsFor('manager', false), investor = jobsFor('investor', true)
assert.equal(investor.length, ALL_JOBS.length)
for (const id of ['message', 'import', 'get-paid', 'budget', 'cancel-rule']) assert.ok(!manager.some(j => j.id === id), `${id} is the investor's`)
assert.ok(manager.some(j => j.id === 'remind') && !noMoney.some(j => j.group === 'Money'), 'no money answers for a manager who doesn\'t see it')

// ── Search
const first = (q: string) => findJobs(investor, q)[0]?.id
assert.equal(first('refund'), 'cancel'); assert.equal(first('How do I move a game?'), 'move'); assert.equal(first('walk in'), 'walk-in')
assert.equal(first('no-show'), 'no-show'); assert.equal(first('didnt turn up'), 'no-show'); assert.equal(first('stripe'), 'get-paid'); assert.equal(first('price'), 'prices')
assert.deepEqual(findJobs(investor, 'zebra'), []); assert.equal(findJobs(investor, '  ').length, investor.length)

// ── Where the button goes
const by = (id: string) => ALL_JOBS.find(j => j.id === id)!
assert.equal(jobHref(by('move'), 'manager', 'x-club'), '/admin?tab=board&venue=x-club')
assert.equal(jobHref(by('prices'), 'investor', 'x-club'), '/admin/courts?venue=x-club'); assert.equal(jobHref(by('prices'), 'manager', 'x-club'), '/admin/setup?venue=x-club')
assert.equal(jobHref(by('remind'), 'investor', 'x-club'), '/admin?tab=analytics&venue=x-club#unpaid-shares')
assert.equal(jobHref(by('walk-in'), 'manager', 'x-club'), '/c/x-club/desk-sheet'); assert.equal(jobHref(by('league'), 'manager', 'x-club'), '/leagues')
console.log('Guide checks passed')
