import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { VENUES } from '@/lib/venues'
import { venueClock } from '@/lib/today'
import { giftReport } from '@/lib/gift-cards'

const DATE = /^\d{4}-\d{2}-\d{2}$/
const dayAt = (iso: string, slug: string) => venueClock(slug, new Date(iso).getTime()).date

// Gift cards for the owner's Reports: sold and used in the period, and what is still owed as court time. For
// investors, and managers who see the money.
export async function GET(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (caller.role !== 'admin' && !(caller.role === 'staff' && caller.seesMoney)) return NextResponse.json({ error: 'The investor has not shared the takings with you.' }, { status: 403 })
  const url = new URL(request.url)
  const slug = url.searchParams.get('venueSlug') ?? ''
  const from = url.searchParams.get('from') ?? '', to = url.searchParams.get('to') ?? ''
  if (!VENUES.some(v => v.slug === slug)) return NextResponse.json({ error: 'Unknown club.' }, { status: 400 })
  if (!covers(caller.reach, { kind: 'club', venueSlug: slug })) return NextResponse.json({ error: 'That club is outside your reach.' }, { status: 403 })
  if (!DATE.test(from) || !DATE.test(to)) return NextResponse.json({ error: 'Pick a period.' }, { status: 400 })

  const admin = createAdminClient() as any
  const { data: all, error } = await admin.from('gift_cards').select('*').eq('venue_slug', slug).eq('status', 'paid')
  if (error) return NextResponse.json({ available: false })
  // Only cards people bought: rewards, packs and money back are wallet credit, not gift card sales.
  const cards = ((all ?? []) as any[]).filter(c => (c.source ?? 'sold') === 'sold')
  const ids = ((cards ?? []) as any[]).map(c => c.id)
  const { data: uses } = ids.length ? await admin.from('gift_card_uses').select('gift_card_id, amount_cents, status, created_at, booking_id').in('gift_card_id', ids) : { data: [] }
  const report = giftReport(
    ((cards ?? []) as any[]).map(c => ({ id: c.id, cents: Number(c.amount_cents), paidOn: dayAt(c.paid_at, slug), expiresOn: c.expires_on })),
    ((uses ?? []) as any[]).map(u => ({ cardId: u.gift_card_id, cents: Number(u.amount_cents), status: u.status, usedOn: dayAt(u.created_at, slug), bookingId: u.booking_id })),
    { from, to }, venueClock(slug, Date.now()).date,
  )
  return NextResponse.json({ available: true, ...report })
}
