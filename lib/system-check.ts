import { smsProvider } from '@/lib/sms'

// What's switched on in this deployment, for the platform page: on or off only (never a key or a password), plus
// the public site address. Read from the server's settings (Vercel → Settings → Environment Variables).
export type Check = { name: string; state: 'on' | 'warn' | 'off'; detail: string; fix?: string }

export function systemChecks(env: Record<string, string | undefined> = process.env): Check[] {
  const stripe = env.STRIPE_SECRET_KEY ?? ''
  const sms = smsProvider(env)
  const site = (env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/$/, '')
  return [
    stripe.startsWith('sk_live_') ? { name: 'Payments', state: 'on', detail: 'Live: real cards are charged' }
      : stripe.startsWith('sk_test_') ? { name: 'Payments', state: 'warn', detail: 'Test mode: no real money moves', fix: 'At launch, swap in the live Stripe keys (STRIPE_SECRET_KEY and the two webhook secrets).' }
      : { name: 'Payments', state: 'off', detail: 'No Stripe key', fix: 'Add STRIPE_SECRET_KEY.' },
    env.STRIPE_WEBHOOK_SECRET ? { name: 'Payment confirmations', state: 'on', detail: 'Stripe tells the app when a payment goes through' }
      : { name: 'Payment confirmations', state: 'off', detail: 'Bookings will not confirm after paying', fix: 'Add STRIPE_WEBHOOK_SECRET.' },
    env.RESEND_API_KEY ? { name: 'Emails', state: 'on', detail: `Sent from ${env.RESEND_FROM || 'the default address'}` }
      : { name: 'Emails', state: 'off', detail: 'No emails are sent', fix: 'Add RESEND_API_KEY and RESEND_FROM.' },
    env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY ? { name: 'Phone alerts', state: 'on', detail: 'Players who allow alerts get them' }
      : { name: 'Phone alerts', state: 'off', detail: 'No phone alerts are sent', fix: 'Add the VAPID keys.' },
    env.APNS_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID ? { name: 'iPhone app alerts', state: 'on', detail: 'Alerts reach the iPhone app through Apple' }
      : { name: 'iPhone app alerts', state: 'warn', detail: 'Off: the iPhone app gets no alerts yet', fix: 'Add APNS_KEY, APNS_KEY_ID and APNS_TEAM_ID (mobile/README.md).' },
    sms && sms !== 'log' ? { name: 'Reminder texts', state: 'on', detail: `Sent through ${sms === 'clicksend' ? 'ClickSend' : 'Twilio'}` }
      : { name: 'Reminder texts', state: 'warn', detail: 'Off: reminders go by app and email only', fix: 'To send texts, set SMS_PROVIDER and that provider’s keys (see lib/sms.ts).' },
    env.CRON_SECRET ? { name: 'Scheduled jobs', state: 'on', detail: 'Reminders and clean-ups can run' }
      : { name: 'Scheduled jobs', state: 'off', detail: 'Reminders and clean-ups cannot run', fix: 'Add CRON_SECRET.' },
    site ? { name: 'Site address in emails and texts', state: /vercel\.app/.test(site) ? 'warn' : 'on', detail: site, ...( /vercel\.app/.test(site) ? { fix: 'Change NEXT_PUBLIC_APP_URL once padeltech.co.nz is set up.' } : {}) }
      : { name: 'Site address in emails and texts', state: 'warn', detail: 'Not set: worked out from each visit', fix: 'Set NEXT_PUBLIC_APP_URL.' },
    env.APPLE_TEAM_ID ? { name: 'iPhone app link', state: 'on', detail: 'Face ID and links open in the iPhone app' }
      : { name: 'iPhone app link', state: 'warn', detail: 'Face ID won’t work in the iPhone app yet', fix: 'Add APPLE_TEAM_ID (mobile/README.md).' },
    env.ANDROID_PACKAGE_NAME && env.ANDROID_SHA256_FINGERPRINTS ? { name: 'Android app link', state: 'on', detail: 'The app opens full-screen' }
      : { name: 'Android app link', state: 'warn', detail: 'The Android app would show an address bar', fix: 'Add ANDROID_PACKAGE_NAME and ANDROID_SHA256_FINGERPRINTS (android/README.md).' },
  ]
}

// The checks the Launch checklist doesn't already have a step for, so nothing is listed twice.
export const checksOutsideLaunch = (checks: Check[]): Check[] => checks.filter(c => ['iPhone app alerts', 'iPhone app link', 'Android app link'].includes(c.name))
