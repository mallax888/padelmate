import webpush from 'web-push'
import { apnsConfigured, sendApns } from '@/lib/apns'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

// Configured lazily (not at module load) so importing this file -- which
// Next.js does for every route during build-time page-data collection --
// doesn't crash the build in a deployment where the VAPID env vars aren't
// set yet.
let configured: boolean | null = null
function isConfigured(): boolean {
  if (configured !== null) return configured
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  if (!publicKey || !privateKey) {
    configured = false
    return false
  }
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:support@padeltech.co.nz',
    publicKey,
    privateKey
  )
  configured = true
  return true
}

export type PushPayload = { title: string; body: string; url?: string }

// A phone shows about four lines, so a long message ends at a whole word with an ellipsis.
export const pushBody = (s: string, max = 178): string => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/\s+\S*$/, '').replace(/[,.:;]$/, '')}…`)

type Subscription = { id: string; endpoint: string; p256dh: string; auth: string }

async function sendToSubscriptions(admin: SupabaseClient<Database>, subs: Subscription[], payload: PushPayload) {
  await Promise.all(subs.map(async sub => {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload)
      )
    } catch (err: any) {
      // 404/410 means the browser has permanently invalidated this
      // subscription (uninstalled, permission revoked, etc.) -- stop
      // trying to send to it.
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        await admin.from('push_subscriptions').delete().eq('id', sub.id)
      }
    }
  }))
}

export async function sendPushToUser(admin: SupabaseClient<Database>, userId: string, message: PushPayload) {
  const payload = { ...message, body: pushBody(message.body) }
  // The test copy keeps alerts in the same outbox as emails (lib/resend.ts), so tests can read who was told what.
  if (process.env.EMAIL_OUTBOX_DIR && process.env.STRIPE_API_HOST === 'localhost') {
    const { mkdirSync, writeFileSync } = await import('node:fs')
    mkdirSync(process.env.EMAIL_OUTBOX_DIR, { recursive: true })
    writeFileSync(`${process.env.EMAIL_OUTBOX_DIR}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.push`, JSON.stringify({ user: userId, ...payload }))
  }
  // The iPhone app's alerts go through Apple (lib/apns.ts); browsers' through web push. Either can be set up alone.
  await sendToApps(admin, userId, payload)
  if (!isConfigured()) return
  const { data: subs } = await admin
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('user_id', userId)
  if (!subs || subs.length === 0) return
  await sendToSubscriptions(admin, subs, payload)
}

async function sendToApps(admin: SupabaseClient<Database>, userId: string, payload: PushPayload) {
  if (!apnsConfigured()) return
  try {
    const { data } = await (admin as any).from('native_push_tokens').select('token').eq('user_id', userId).eq('platform', 'ios')
    const tokens = ((data ?? []) as { token: string }[]).map(r => r.token)
    const results = await sendApns(tokens, payload)
    const gone = results.filter(r => r.gone).map(r => r.token)
    if (gone.length) await (admin as any).from('native_push_tokens').delete().in('token', gone)
  } catch (e) { console.error('Could not send an app alert', e) }
}
