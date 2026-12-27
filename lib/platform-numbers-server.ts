// Server-only: load what the PadelTech numbers page needs, across every club. 13 months back covers the 6-month
// chart, 12 months and the month they are compared with.
import { platformNumbers, type PlatformNumbers, type PlatformPeriod, type PGame, type PPayment, type PClub } from '@/lib/platform-numbers'
import { clubStates } from '@/lib/live-clubs'
import { VENUES } from '@/lib/venues'

const PAGE = 1000
async function paged<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = []
  for (let page = 0; page < 100; page++) {
    const { data, error } = await q(page * PAGE, page * PAGE + PAGE - 1)
    if (error) throw error
    out.push(...(data ?? []))
    if ((data ?? []).length < PAGE) break
  }
  return out
}

export async function loadPlatformNumbers(admin: any, period: PlatformPeriod, nowMs: number): Promise<PlatformNumbers> {
  const since = new Date(nowMs - 400 * 86400000).toISOString()
  const sinceDay = since.slice(0, 10)
  const [payRows, courtRows, bookingRows, states] = await Promise.all([
    paged<any>((a, b) => admin.from('payment_accounts').select('venue_slug, created_at, paid_cents, app_fee_cents').gte('created_at', since).order('created_at').range(a, b)),
    paged<any>((a, b) => admin.from('courts').select('id, venue_slug').order('id').range(a, b)),
    paged<any>((a, b) => admin.from('bookings').select('id, court_id, date, user_id').gte('date', sinceDay).in('status', ['confirmed', 'completed']).order('id').range(a, b)),
    clubStates(),
  ])
  const venueOf = new Map<string, string>(courtRows.map((c: any) => [c.id, c.venue_slug]))
  const ids = bookingRows.map((b: any) => b.id)
  const friends = new Map<string, string[]>()
  for (let k = 0; k < ids.length; k += 300) {
    const { data } = await admin.from('booking_splits').select('booking_id, user_id').in('booking_id', ids.slice(k, k + 300)).not('user_id', 'is', null)
    for (const s of (data ?? []) as any[]) friends.set(s.booking_id, [...(friends.get(s.booking_id) ?? []), s.user_id])
  }
  const payments: PPayment[] = payRows.map((p: any) => ({ venueSlug: p.venue_slug, createdAt: p.created_at, paidCents: Number(p.paid_cents) || 0, feeCents: Number(p.app_fee_cents) || 0 }))
  const games: PGame[] = bookingRows.filter((b: any) => venueOf.has(b.court_id))
    .map((b: any) => ({ venueSlug: venueOf.get(b.court_id)!, date: b.date, players: [b.user_id, ...(friends.get(b.id) ?? [])].filter(Boolean) }))
  const clubs: PClub[] = VENUES.map(v => ({ slug: v.slug, name: v.name, state: states[v.slug] ?? 'off' }))
  return platformNumbers({ payments, games, clubs }, period, nowMs)
}
