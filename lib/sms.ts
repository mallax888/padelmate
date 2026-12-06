// Text messages. Which provider sends them is a setting (SMS_PROVIDER): 'clicksend' or 'twilio' with their keys, or
// 'log' (tests: nothing leaves the server, the text is only recorded). With no provider set, texts are off and nothing
// else changes. This file is pure: it builds the text and the provider's request; lib/sms-server.ts sends and records.

export type SmsProvider = 'clicksend' | 'twilio' | 'log'

export function smsProvider(env: Record<string, string | undefined> = process.env): SmsProvider | null {
  const p = (env.SMS_PROVIDER ?? '').toLowerCase()
  if (p === 'log') return 'log'
  if (p === 'clicksend' && env.CLICKSEND_USERNAME && env.CLICKSEND_API_KEY) return 'clicksend'
  if (p === 'twilio' && env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && (env.TWILIO_FROM || env.TWILIO_MESSAGING_SERVICE_SID)) return 'twilio'
  return null
}

// Phones count a text in 160-letter parts, or 70 once one letter falls outside the basic set (a curly quote or a
// dash is enough to halve it, and double the cost). So texts are kept to the basic set.
const SWAPS: [RegExp, string][] = [[/[‘’]/g, "'"], [/[“”]/g, '"'], [/[–—]/g, '-'], [/·/g, '-'], [/…/g, '...'], [/ /g, ' ']]
const GSM = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/
export function plainText(s: string): string {
  let t = s
  for (const [re, to] of SWAPS) t = t.replace(re, to)
  return Array.from(t).filter(ch => GSM.test(ch)).join('')
}
export function segments(s: string): number {
  if (GSM.test(s)) return s.length <= 160 ? 1 : Math.ceil(s.length / 153)
  return s.length <= 70 ? 1 : Math.ceil(s.length / 67)
}

// "Sat 6pm", "Sat 6:30pm" -- short, for a text.
export function shortWhen(date: string, time: string): string {
  const day = new Intl.DateTimeFormat('en-NZ', { weekday: 'short', timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z'))
  const h = parseInt(time.slice(0, 2), 10), m = time.slice(3, 5)
  return `${day} ${(h % 12) || 12}${m === '00' ? '' : ':' + m}${h < 12 ? 'am' : 'pm'}`
}

export function shareText(o: { first: string | null; amount: string; court: string; club: string; when: string; lastCall?: boolean; payUrl: string; stopUrl: string }): string {
  const hi = o.first ? `Hi ${o.first}, ` : ''
  const lead = o.lastCall ? `last call: your ${o.amount} share for ${o.court} at ${o.club}, ${o.when} is still unpaid.` : `your ${o.amount} share for ${o.court} at ${o.club}, ${o.when} is still to pay.`
  return plainText(`PadelMate: ${hi}${lead} Pay here: ${o.payUrl} Stop texts: ${o.stopUrl}`)
}

// The provider's request, ready for fetch. (Never logged: it carries the keys.)
export function providerRequest(p: Exclude<SmsProvider, 'log'>, to: string, body: string, env: Record<string, string | undefined> = process.env): { url: string; init: RequestInit } {
  if (p === 'clicksend') {
    const auth = Buffer.from(`${env.CLICKSEND_USERNAME}:${env.CLICKSEND_API_KEY}`).toString('base64')
    return { url: 'https://rest.clicksend.com/v3/sms/send', init: { method: 'POST', headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ source: 'padelmate', to, body, ...(env.SMS_FROM ? { from: env.SMS_FROM } : {}) }] }) } }
  }
  const auth = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString('base64')
  const form = new URLSearchParams({ To: to, Body: body })
  if (env.TWILIO_MESSAGING_SERVICE_SID) form.set('MessagingServiceSid', env.TWILIO_MESSAGING_SERVICE_SID); else form.set('From', env.TWILIO_FROM!)
  return { url: `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, init: { method: 'POST', headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() } }
}

// Did the provider take it? Their answers differ; this reads either.
export function providerResult(p: Exclude<SmsProvider, 'log'>, httpOk: boolean, json: any): { ok: boolean; id: string | null; error: string | null } {
  if (p === 'clicksend') {
    const m = json?.data?.messages?.[0]
    const ok = httpOk && m?.status === 'SUCCESS'
    return { ok, id: m?.message_id ?? null, error: ok ? null : String(m?.status ?? json?.response_msg ?? 'failed').slice(0, 200) }
  }
  const ok = httpOk && typeof json?.sid === 'string'
  return { ok, id: json?.sid ?? null, error: ok ? null : String(json?.message ?? 'failed').slice(0, 200) }
}
