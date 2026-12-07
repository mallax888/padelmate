// Single source of truth for court pricing, used both for the booking UI's
// live preview (client) and for verifying/correcting what actually gets
// charged (server) -- the two must never drift or the server-verified price
// stops matching what the customer was shown.
import { applyTestChange, testChangePerHour, type PriceTest } from '@/lib/price-tests'

export function isPeakTime(dateStr: string | null, timeStr: string | null): boolean {
  if (!dateStr || !timeStr) return false
  const d = new Date(dateStr + 'T00:00:00')
  const day = d.getDay()
  const hour = parseInt(timeStr.slice(0, 2))
  const isWeekend = day === 0 || day === 6
  const isEvening = hour >= 17 && hour < 21
  return isWeekend || isEvening
}

// The court's list price per hour at that start time (the peak rate in the evening
// and at weekends where the court has one), with any price test the owner is trying
// from Suggestions (lib/insights.ts) applied.
type PricedCourt = { id?: string; price_per_hour: number; price_per_hour_peak: number | null }
export function basePricePerHour(court: PricedCourt, dateStr: string, timeStr: string, tests?: PriceTest[] | null): number {
  const base = isPeakTime(dateStr, timeStr) && court.price_per_hour_peak ? court.price_per_hour_peak : court.price_per_hour
  return court.id && tests?.length ? applyTestChange(base, testChangePerHour(tests, court.id, dateStr, timeStr)) : base
}

export function computeCourtPrice(
  court: PricedCourt,
  dateStr: string,
  timeStr: string,
  durationHours: number,
  discount: number,
  tests?: PriceTest[] | null,
): number {
  return toCents(basePricePerHour(court, dateStr, timeStr, tests) * (1 - discount) * durationHours)
}

// Prices are worked out to the cent (a $70/hr court with 15% off is $59.50 an hour, not $60), so a price is never
// rounded up or down by up to 50c and every length adds up.
export const toCents = (n: number): number => Math.round(n * 100) / 100
