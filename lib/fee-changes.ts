// Changing PadelMate's fee for a club, safely. Pure: tested on its own.
//   * Only the people named in PLATFORM_ADMIN_EMAILS (a setting in Vercel, not something an account can be given in the
//     app) can change a club's fee. With no one named, nobody can.
//   * A rise needs notice: it can start no sooner than NOTICE_DAYS after today. A cut can start straight away.
//   * A change is scheduled, the club owner is told at once, and it switches on by itself on its start date.
import { MAX_FEE_FIXED, MAX_FEE_PERCENT, type FeeSetting } from '@/lib/connect-rules'

export const NOTICE_DAYS = 30

export function platformAdminEmails(env: Record<string, string | undefined> = process.env): string[] {
  return (env.PLATFORM_ADMIN_EMAILS ?? '').split(',').map(e => e.trim().toLowerCase()).filter(e => /.+@.+\..+/.test(e))
}
export const canChangeFees = (email: string | null | undefined, env: Record<string, string | undefined> = process.env): boolean =>
  !!email && platformAdminEmails(env).includes(email.trim().toLowerCase())

const addDays = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
export const earliestRise = (today: string) => addDays(today, NOTICE_DAYS)

// Up if either part goes up (a bigger percentage, or a bigger fixed amount): that needs notice.
export const isRise = (from: FeeSetting, to: FeeSetting) => to.percent > from.percent || to.fixed > from.fixed

export type FeePlan =
  | { ok: true; fee: FeeSetting; startsOn: string; rise: boolean; now: boolean }
  | { ok: false; error: string }

export function planFeeChange(i: { current: FeeSetting; percent: unknown; fixed: unknown; startsOn: unknown; today: string }): FeePlan {
  const p = Number(i.percent), f = Number(i.fixed ?? 0)
  if (i.percent === '' || i.percent == null || !Number.isFinite(p) || p < 0 || p > MAX_FEE_PERCENT) return { ok: false, error: `Enter a fee between 0% and ${MAX_FEE_PERCENT}%.` }
  if (!Number.isFinite(f) || f < 0 || f > MAX_FEE_FIXED) return { ok: false, error: `Enter a fixed amount between 0 and ${MAX_FEE_FIXED}.` }
  const fee = { percent: Math.round(p * 100) / 100, fixed: Math.round(f * 100) / 100 }
  if (fee.percent === i.current.percent && fee.fixed === i.current.fixed) return { ok: false, error: 'That is the fee already.' }
  if (typeof i.startsOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(i.startsOn)) return { ok: false, error: 'Pick the day the new fee starts.' }
  if (i.startsOn < i.today) return { ok: false, error: 'The start day has already passed.' }
  const rise = isRise(i.current, fee)
  if (rise && i.startsOn < earliestRise(i.today)) return { ok: false, error: `A higher fee needs ${NOTICE_DAYS} days' notice. The earliest it can start is ${earliestRise(i.today)}.` }
  return { ok: true, fee, startsOn: i.startsOn, rise, now: i.startsOn === i.today }
}

export const feeText = (f: FeeSetting, sign = '$') => `${f.percent}%${f.fixed > 0 ? ` + ${sign}${f.fixed.toFixed(2)}` : ''}`

export const dayText = (d: string) => new Intl.DateTimeFormat('en-NZ', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'))

// What the club owner is told when a change is scheduled.
export function noticeText(o: { club: string; from: FeeSetting; to: FeeSetting; startsOn: string; sign?: string }): { title: string; body: string } {
  const rise = isRise(o.from, o.to)
  return {
    title: rise ? `PadelMate's fee for ${o.club} is changing` : `Good news: PadelMate's fee for ${o.club} is going down`,
    body: `From ${dayText(o.startsOn)}, PadelMate's fee on each payment goes from ${feeText(o.from, o.sign)} to ${feeText(o.to, o.sign)}. Payments before then keep the old fee. You can see every change in Club settings › Payouts.`,
  }
}
