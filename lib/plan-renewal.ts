// A plan that is about to end, or has just ended: what Home, Membership and the reminder say about it (pure, so they
// all say the same). A plan is paid a month at a time and never renews by itself; renewing early keeps the days left.
import type { Plan } from '@/lib/plan-rules'
import type { SavingsLine } from '@/lib/plan-savings'

export const LAST_WEEK = 7    // days before the end that Home starts to say so
export const TELL_BEFORE = 3  // days before the end that the one alert and email go out
export const AFTER_DAYS = 7   // days after it ended that Home offers it back

// A month on, the way a paid plan is extended (lib/club-plans.ts uses this too, so the date promised is the date given).
export const monthOn = (fromMs: number): number => { const d = new Date(fromMs); d.setMonth(d.getMonth() + 1); return d.getTime() }

const isoDay = (ms: number, tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms))
// Whole days on the club's calendar: 0 is today, 1 is tomorrow.
export const daysUntil = (endMs: number, nowMs: number, tz: string): number => Math.max(0, Math.round((Date.parse(`${isoDay(endMs, tz)}T12:00:00Z`) - Date.parse(`${isoDay(nowMs, tz)}T12:00:00Z`)) / 86400000))
export const longDay = (ms: number, tz: string): string => new Intl.DateTimeFormat('en-NZ', { timeZone: tz, day: 'numeric', month: 'long' }).format(new Date(ms))
// "today", "tomorrow", "Saturday", and from a week away the date, as "Wednesday" would read as this one.
export function endWord(endMs: number, nowMs: number, tz: string): string {
  const n = daysUntil(endMs, nowMs, tz)
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  return n < 7 ? new Intl.DateTimeFormat('en-NZ', { timeZone: tz, weekday: 'long' }).format(new Date(endMs)) : longDay(endMs, tz)
}
export const onDay = (word: string): string => (word === 'today' || word === 'tomorrow' ? word : `on ${word}`) // "ends on Saturday"

export type Renewal = {
  state: 'ending' | 'ended'
  key: string; plan: string; discount: number
  price: number | null // null when the club no longer sells it: they can only pick another
  days: number; day: string // ending: "3", "Saturday"
  until: string             // how long another month would run: "2 February"
  saved: number | null      // only when the plan saved more than it cost
}

export function renewalOf(o: { state: 'ending' | 'ended'; tier: string; plan: Plan | null; endMs: number; nowMs: number; tz: string; month: SavingsLine | null }): Renewal | null {
  const days = daysUntil(o.endMs, o.nowMs, o.tz)
  if (o.state === 'ending' && days > LAST_WEEK) return null
  const price = o.plan && o.plan.active && o.plan.price > 0 ? o.plan.price : null
  const saved = o.month && o.plan && o.month.saved > o.plan.price ? o.month.saved : null
  return {
    state: o.state, key: o.tier, plan: o.plan?.name ?? o.tier.charAt(0).toUpperCase() + o.tier.slice(1), discount: o.plan?.discountPercent ?? 0,
    price, days, day: endWord(o.endMs, o.nowMs, o.tz), until: longDay(monthOn(Math.max(o.nowMs, o.endMs)), o.tz), saved,
  }
}

// The one alert, 3 days before.
export function endingWords(r: Renewal, club: string | null): { title: string; body: string } {
  const at = club ? ` at ${club}` : ''
  return {
    title: `Your ${r.plan} plan ends ${onDay(r.day)}`,
    body: r.price === null ? `You can pick another plan${at} any time.` : r.discount > 0 ? `Renew to keep ${r.discount}% off courts${at}.` : `Renew to keep it going${at}.`,
  }
}
