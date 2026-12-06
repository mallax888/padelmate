// Server-only: send a text to a player and record it (database 057). Quietly does nothing when texts are off (no
// provider set), the player has no mobile, has stopped reminder texts, or was texted about the same thing recently.
import { createHmac, timingSafeEqual } from 'node:crypto'
import { plainText, providerRequest, providerResult, segments, smsProvider } from '@/lib/sms'

export type TextOutcome = 'sent' | 'test' | 'off' | 'no-mobile' | 'stopped' | 'recent' | 'failed'

const secret = () => process.env.UNSUBSCRIBE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
export const stopSig = (userId: string) => createHmac('sha256', secret()).update('sms-stop:' + userId).digest('hex').slice(0, 12)
export function verifyStop(userId: unknown, sig: unknown): userId is string {
  if (typeof userId !== 'string' || typeof sig !== 'string' || !/^[0-9a-f-]{36}$/.test(userId) || sig.length !== 12 || !secret()) return false
  const a = Buffer.from(stopSig(userId)), b = Buffer.from(sig)
  return a.length === b.length && timingSafeEqual(a, b)
}
export const stopUrl = (origin: string, userId: string) => `${origin.replace(/\/$/, '')}/texts?u=${userId}&s=${stopSig(userId)}`

export async function textPlayer(admin: any, o: { userId: string; venueSlug: string | null; kind: string; refId: string; body: string; gapHours?: number }): Promise<TextOutcome> {
  const provider = smsProvider()
  if (!provider) return 'off'
  const { data: p, error: pErr } = await admin.from('profiles').select('phone, sms_reminders').eq('id', o.userId).maybeSingle()
  if (pErr) return 'off' // before database 057
  if (!p?.phone || !/^\+\d{8,15}$/.test(p.phone)) return 'no-mobile'
  if (p.sms_reminders === false) return 'stopped'
  const since = new Date(Date.now() - (o.gapHours ?? 12) * 3600 * 1000).toISOString()
  const { data: recent } = await admin.from('sms_log').select('id').eq('kind', o.kind).eq('ref_id', o.refId).in('status', ['sent', 'test']).gte('created_at', since).limit(1)
  if ((recent ?? []).length) return 'recent'

  const body = plainText(o.body)
  const row: any = { user_id: o.userId, venue_slug: o.venueSlug, kind: o.kind, ref_id: o.refId, segments: segments(body) }
  if (provider === 'log') {
    await admin.from('sms_log').insert({ ...row, status: 'test', provider_id: body.slice(0, 480) })
    return 'test'
  }
  try {
    const { url, init } = providerRequest(provider, p.phone, body)
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(8000) })
    const json = await res.json().catch(() => ({}))
    const r = providerResult(provider, res.ok, json)
    await admin.from('sms_log').insert({ ...row, status: r.ok ? 'sent' : 'failed', provider_id: r.id, error: r.error })
    if (!r.ok) console.error('Text not sent', o.kind, r.error)
    return r.ok ? 'sent' : 'failed'
  } catch (err) {
    console.error('Text not sent', o.kind, err)
    await admin.from('sms_log').insert({ ...row, status: 'failed', error: String((err as Error)?.message ?? err).slice(0, 200) })
    return 'failed'
  }
}
