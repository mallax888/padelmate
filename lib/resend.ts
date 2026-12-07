import { Resend } from 'resend'

let _resend: Resend | undefined

// Constructed lazily so importing this module (which Next.js does for every
// API route during build-time page-data collection) doesn't crash the build
// when RESEND_API_KEY isn't set in a given deployment's environment.
// Test kit only: with EMAIL_OUTBOX_DIR set, emails are saved there as JSON files instead of being sent, so the tests
// can read and photograph exactly what a player would get. Never set on Vercel.
function outbox(dir: string): Resend {
  const save = async (m: any) => {
    const fs = await import('node:fs'); const path = await import('node:path')
    fs.mkdirSync(dir, { recursive: true })
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ to: m.to, from: m.from, subject: m.subject, html: m.html }))
    return { data: { id }, error: null }
  }
  return { emails: { send: save }, batch: { send: async (ms: any[]) => ({ data: { data: await Promise.all(ms.map(save)) }, error: null }) } } as any
}

export const resend = new Proxy({} as Resend, {
  get(_target, prop, receiver) {
    if (!_resend) {
      _resend = process.env.EMAIL_OUTBOX_DIR ? outbox(process.env.EMAIL_OUTBOX_DIR) : new Resend(process.env.RESEND_API_KEY)
    }
    return Reflect.get(_resend, prop, receiver)
  },
})

// onboarding@resend.dev is Resend's sandbox sender. It only delivers to the
// address that owns the Resend account, so in production every confirmation,
// reminder and refund notice silently reaches nobody: Resend accepts the send
// and returns success, the mail just never arrives.
//
// Going live is therefore an environment variable rather than a deploy --
// verify a domain in Resend, add its DNS records, then set RESEND_FROM to
// something like "PadelMate <bookings@yourdomain>".
const SANDBOX_FROM = 'PadelMate <onboarding@resend.dev>'

export function emailFrom(): string {
  const configured = process.env.RESEND_FROM?.trim()
  if (configured) return configured
  if (process.env.VERCEL_ENV === 'production') {
    console.error(
      'RESEND_FROM is not set, so mail is going out from the Resend sandbox address and ' +
      'members will not receive it. Verify a domain in Resend and set RESEND_FROM.',
    )
  }
  return SANDBOX_FROM
}
