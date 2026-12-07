// Server-only: load one month of a club's card payments for its fee statement.
import { buildStatement, type Statement } from '@/lib/fee-statement'
import { timezoneForVenueSlug } from '@/lib/timezone'

export async function loadStatement(admin: any, venueSlug: string, month: string): Promise<Statement | null> {
  const from = new Date(`${month}-01T00:00:00Z`); from.setUTCDate(from.getUTCDate() - 1)
  const to = new Date(`${month}-01T00:00:00Z`); to.setUTCMonth(to.getUTCMonth() + 1); to.setUTCDate(to.getUTCDate() + 1)
  const rows: any[] = []
  for (let page = 0; page < 50; page++) {
    const { data, error } = await admin.from('payment_accounts').select('payment_intent, created_at, paid_cents, app_fee_cents, stripe_fee_cents')
      .eq('venue_slug', venueSlug).gte('created_at', from.toISOString()).lt('created_at', to.toISOString()).order('created_at').range(page * 1000, page * 1000 + 999)
    if (error) return null
    rows.push(...(data ?? []))
    if ((data ?? []).length < 1000) break
  }
  return buildStatement(rows, month, timezoneForVenueSlug(venueSlug))
}

// The last 12 months, newest first, in the club's time.
export function recentMonths(venueSlug: string, nowMs: number): string[] {
  const now = new Intl.DateTimeFormat('en-CA', { timeZone: timezoneForVenueSlug(venueSlug) }).format(new Date(nowMs)).slice(0, 7)
  const out: string[] = []
  const d = new Date(`${now}-15T12:00:00Z`)
  for (let i = 0; i < 12; i++) { out.push(d.toISOString().slice(0, 7)); d.setUTCMonth(d.getUTCMonth() - 1) }
  return out
}
