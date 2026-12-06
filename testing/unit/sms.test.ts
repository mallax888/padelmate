// Text messages (lib/sms.ts): which provider is on, keeping texts to the cheap basic letters, counting parts, the
// share reminder wording, and reading each provider's answer.
// Run: npx -y tsx@4.19.2 testing/unit/sms.test.ts
import assert from 'node:assert/strict'
import { plainText, providerRequest, providerResult, segments, shareText, shortWhen, smsProvider } from '@/lib/sms'
let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }

check('provider: off unless chosen and its keys are there', () => {
  assert.equal(smsProvider({}), null)
  assert.equal(smsProvider({ SMS_PROVIDER: 'clicksend', CLICKSEND_USERNAME: 'u' }), null)
  assert.equal(smsProvider({ SMS_PROVIDER: 'clicksend', CLICKSEND_USERNAME: 'u', CLICKSEND_API_KEY: 'k' }), 'clicksend')
  assert.equal(smsProvider({ SMS_PROVIDER: 'twilio', TWILIO_ACCOUNT_SID: 'a', TWILIO_AUTH_TOKEN: 't' }), null)
  assert.equal(smsProvider({ SMS_PROVIDER: 'Twilio', TWILIO_ACCOUNT_SID: 'a', TWILIO_AUTH_TOKEN: 't', TWILIO_FROM: '+1' }), 'twilio')
  assert.equal(smsProvider({ SMS_PROVIDER: 'log' }), 'log')
})
check('plain letters only: curly quotes, dashes and dots swapped, emoji dropped', () => {
  assert.equal(plainText('Court 1 · Sat — it’s “on” 🎾'), 'Court 1 - Sat - it\'s "on" ')
  assert.equal(segments('a'.repeat(160)), 1); assert.equal(segments('a'.repeat(161)), 2); assert.equal(segments('é'.repeat(10)), 1)
  assert.equal(segments('ā'.repeat(71)), 2)
})
check('times read short', () => {
  assert.equal(shortWhen('2026-12-12', '18:00:00'), 'Sat 6pm'); assert.equal(shortWhen('2026-12-12', '09:30'), 'Sat 9:30am'); assert.equal(shortWhen('2026-12-12', '12:00'), 'Sat 12pm')
})
check('the share text says who, what, where, when, how to pay and how to stop, in two parts at most', () => {
  const t = shareText({ first: 'Jonesy', amount: '$23', court: 'Court 1', club: 'Pacific Padel Takapuna', when: 'Sat 6pm', payUrl: 'https://padelmate.co.nz/mybookings', stopUrl: 'https://padelmate.co.nz/texts?u=a0000000-0000-0000-0000-000000000003&s=abcdef123456' })
  assert.match(t, /^PadelMate: Hi Jonesy, your \$23 share for Court 1 at Pacific Padel Takapuna, Sat 6pm is still to pay\. Pay here: https:\/\/padelmate\.co\.nz\/mybookings Stop texts: /)
  assert.ok(segments(t) <= 2, String(t.length))
  assert.match(shareText({ first: null, amount: '$23', court: 'C', club: 'X', when: 'W', lastCall: true, payUrl: 'p', stopUrl: 's' }), /^PadelMate: last call: your \$23 share/)
})
check('provider requests carry the number and text; answers are read', () => {
  const env = { CLICKSEND_USERNAME: 'u', CLICKSEND_API_KEY: 'k', TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 't', TWILIO_FROM: '+6400' }
  const c = providerRequest('clicksend', '+6421000000', 'hi', env)
  assert.equal(c.url, 'https://rest.clicksend.com/v3/sms/send'); assert.equal(JSON.parse(String(c.init.body)).messages[0].to, '+6421000000')
  const w = providerRequest('twilio', '+6421000000', 'hi', env)
  assert.match(w.url, /Accounts\/AC1\/Messages\.json$/); assert.match(String(w.init.body), /To=%2B6421000000/); assert.match(String(w.init.body), /From=%2B6400/)
  assert.deepEqual(providerResult('clicksend', true, { data: { messages: [{ status: 'SUCCESS', message_id: 'm1' }] } }), { ok: true, id: 'm1', error: null })
  assert.equal(providerResult('clicksend', true, { data: { messages: [{ status: 'INVALID_RECIPIENT' }] } }).ok, false)
  assert.deepEqual(providerResult('twilio', true, { sid: 'SM1' }), { ok: true, id: 'SM1', error: null })
  assert.equal(providerResult('twilio', false, { message: 'bad' }).error, 'bad')
})
console.log(`${pass} sms checks passed`)
