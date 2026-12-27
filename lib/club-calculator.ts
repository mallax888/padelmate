// The new club calculator: what a club takes now, what it could take with more of its hours booked, PadelTech's fee
// and what the club keeps. Pure, so the page and the tests share it. A guide, not a promise.
import { DEFAULT_FEE_PERCENT } from '@/lib/connect-rules'

export type CalcInput = { courts: number; offPeak: number; peak: number; hoursPerDay: number; busyPct: number; extraPct: number; feePercent?: number }
export type CalcResult = {
  courtHours: number // a month's court-hours on sale
  peakShare: number // share of those hours at peak price (0-1)
  avgPrice: number
  nowPct: number; withPct: number
  takeNow: number; takeWith: number; fee: number; keep: number
  extraAfterFee: number // a month, after PadelTech's fee
  extraYear: number
}

export const DAYS_PER_MONTH = 365 / 12
export const LIMITS = { courts: [1, 20], price: [10, 200], hours: [6, 18], busy: [5, 95], extra: [0, 30] } as const
const clamp = (n: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo))

// Peak is the app's own rule: weekday evenings 5–9pm and all weekend. A club open h hours a day has
// 5 × min(h, 4) weekday peak hours plus 2 × h weekend hours out of 7 × h a week (it assumes evenings are open).
export function peakShareFor(hoursPerDay: number): number {
  const h = clamp(hoursPerDay, LIMITS.hours)
  return (5 * Math.min(h, 4) + 2 * h) / (7 * h)
}

export function calculate(i: CalcInput): CalcResult {
  const courts = Math.round(clamp(i.courts, LIMITS.courts)), hours = clamp(i.hoursPerDay, LIMITS.hours)
  const offPeak = clamp(i.offPeak, LIMITS.price), peak = clamp(i.peak, LIMITS.price)
  const nowPct = clamp(i.busyPct, LIMITS.busy), withPct = Math.min(100, nowPct + clamp(i.extraPct, LIMITS.extra))
  const feePct = i.feePercent ?? DEFAULT_FEE_PERCENT
  const courtHours = Math.round(courts * hours * DAYS_PER_MONTH)
  const peakShare = peakShareFor(hours)
  const avgPrice = peakShare * peak + (1 - peakShare) * offPeak
  const r = (n: number) => Math.round(n)
  const takeNow = courtHours * avgPrice * nowPct / 100
  const takeWith = courtHours * avgPrice * withPct / 100
  const fee = takeWith * feePct / 100
  const keep = takeWith - fee
  return { courtHours, peakShare, avgPrice: Math.round(avgPrice * 100) / 100, nowPct, withPct, takeNow: r(takeNow), takeWith: r(takeWith), fee: r(fee), keep: r(keep), extraAfterFee: r(keep - takeNow), extraYear: r((keep - takeNow) * 12) }
}
