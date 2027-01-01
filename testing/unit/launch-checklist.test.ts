import assert from 'node:assert/strict'
import { buildChecklist, allItems, isDone, manualKeys, launchDate, daysToGo } from '../../lib/launch-checklist'

const none = { liveClubs: [], stripeReady: [], teamClubs: [], pricedClubs: [] }
// Nothing set: no auto step is done, no hand step is done.
const empty = allItems(buildChecklist({}, none, {}))
assert.equal(empty.filter(isDone).length, 0)
assert.ok(empty.length >= 25, 'every section has its steps')
assert.equal(new Set(empty.map(i => i.key)).size, empty.length, 'keys are unique')

// Test mode is a warning, live is done; never shows a key.
const test = allItems(buildChecklist({ STRIPE_SECRET_KEY: 'sk_test_abc123' }, none, {}))
assert.equal(test.find(i => i.key === 'stripe-live')!.auto, 'warn')
assert.ok(!JSON.stringify(test).includes('sk_test_abc123'), 'no key in the checklist')
assert.equal(allItems(buildChecklist({ STRIPE_SECRET_KEY: 'sk_live_x' }, none, {})).find(i => i.key === 'stripe-live')!.auto, 'on')

// Site and email address.
const env = { NEXT_PUBLIC_APP_URL: 'https://padelclub-nz.vercel.app', RESEND_FROM: 'PadelTech <hello@padeltech.co.nz>' }
const e = allItems(buildChecklist(env, none, {}))
assert.equal(e.find(i => i.key === 'site')!.auto, 'warn')
assert.equal(e.find(i => i.key === 'email-from')!.auto, 'on')
assert.equal(allItems(buildChecklist({ NEXT_PUBLIC_APP_URL: 'https://padeltech.co.nz/' }, none, {})).find(i => i.key === 'site')!.auto, 'on')

// Pilot club: done only when every live club has it.
const facts = { liveClubs: ['a', 'b'], stripeReady: ['a'], teamClubs: ['a', 'b'], pricedClubs: ['a', 'b'] }
const c = allItems(buildChecklist({}, facts, {}))
assert.equal(c.find(i => i.key === 'club-live')!.auto, 'on')
assert.equal(c.find(i => i.key === 'club-stripe')!.auto, 'warn')
assert.equal(c.find(i => i.key === 'club-team')!.auto, 'on')

// Hand ticks.
const t = allItems(buildChecklist({}, none, { company: { done: true, by: 'MP', at: '2027-01-05T00:00:00Z' } }))
assert.equal(isDone(t.find(i => i.key === 'company')!), true)
assert.ok(manualKeys().includes('company') && !manualKeys().includes('stripe-live'), 'only hand steps can be ticked')

// Launch day.
assert.equal(launchDate({}), '2027-02-28'); assert.equal(launchDate({ LAUNCH_DATE: '2027-03-15' }), '2027-03-15'); assert.equal(launchDate({ LAUNCH_DATE: 'soon' }), '2027-02-28')
assert.equal(daysToGo('2027-02-27', '2027-02-28'), 1); assert.equal(daysToGo('2026-12-23', '2027-02-28'), 67); assert.equal(daysToGo('2027-03-01', '2027-02-28'), -1)
// Everything done (all switched on, every club ready, every hand step ticked): the checklist is finished, so it hides.
const fullEnv = { STRIPE_SECRET_KEY: 'sk_live_x', STRIPE_WEBHOOK_SECRET: 'w', NEXT_PUBLIC_APP_URL: 'https://padeltech.co.nz', RESEND_API_KEY: 'r',
  RESEND_FROM: 'hello@padeltech.co.nz', CRON_SECRET: 'c', NEXT_PUBLIC_VAPID_PUBLIC_KEY: 'v', VAPID_PRIVATE_KEY: 'v', SMS_PROVIDER: 'clicksend',
  NEXT_PUBLIC_SENTRY_DSN: 's', NEXT_PUBLIC_GOOGLE_SIGNIN: 'on' }
const ready = { liveClubs: ['a'], stripeReady: ['a'], teamClubs: ['a'], pricedClubs: ['a'], clock: { state: 'on' as const, detail: 'On time.' } }
const ticked = Object.fromEntries(manualKeys().map(k => [k, { done: true, by: 'MP', at: null }]))
assert.equal(allItems(buildChecklist(fullEnv, ready, ticked)).every(isDone), true, 'all done → finished')
const oneLeft = { ...ticked, 'real-test': { done: false, by: null, at: null } }
assert.equal(allItems(buildChecklist(fullEnv, ready, oneLeft)).every(isDone), false, 'one step left → still shown')
console.log('launch checklist: all passed')

// The jobs step goes by when they really last ran, never by a setting.
const jobs = (clock?: any) => allItems(buildChecklist({ CRON_SECRET: 'x' }, { ...none, clock }, {})).find(i => i.key === 'jobs')!
assert.equal(jobs().auto, 'off')
assert.equal(jobs({ state: 'on', detail: 'On time. Last ran 4 minutes ago.' }).auto, 'on')
assert.equal(jobs({ state: 'warn', detail: 'Running late.' }).auto, 'warn')
