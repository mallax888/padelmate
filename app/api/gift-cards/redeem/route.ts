import { venueClock } from '@/lib/today'
import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { getVenue } from '@/lib/venues'
import { normalGiftCode } from '@/lib/gift-cards'
import { syncClubs } from '@/lib/clubs-sync'

// Add a gift card to your account. A card can be added once, by one person; after that it comes off their bookings at
// the card's club.
export async function POST(request: Request) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return NextResponse.json({ error: 'Sign in first' }, { status: 401 })
  const { code: raw } = await request.json().catch(() => ({}))
  const code = normalGiftCode(raw)
  if (!code) return NextResponse.json({ error: 'That code doesn’t look right. It looks like PM-7KQ4-2XNB.' }, { status: 400 })

  const admin = createAdminClient() as any
  const { data: card } = await admin.from('gift_cards').select('id, venue_slug, amount_cents, status, expires_on, redeemed_by').eq('code', code).maybeSingle()
  if (!card || card.status !== 'paid') return NextResponse.json({ error: 'We can’t find that gift card' }, { status: 404 })
  const venueName = getVenue(card.venue_slug).name
  if (card.redeemed_by === session.user.id) return NextResponse.json({ ok: true, already: true, venueSlug: card.venue_slug, venueName, cents: card.amount_cents })
  if (card.redeemed_by) return NextResponse.json({ error: 'That gift card has already been added to an account' }, { status: 409 })
  if (card.expires_on && card.expires_on < venueClock(card.venue_slug, Date.now()).date) return NextResponse.json({ error: 'That gift card has expired' }, { status: 410 })

  const { data: won } = await admin.from('gift_cards').update({ redeemed_by: session.user.id, redeemed_at: new Date().toISOString() })
    .eq('id', card.id).is('redeemed_by', null).select('id').maybeSingle()
  if (!won) return NextResponse.json({ error: 'That gift card has already been added to an account' }, { status: 409 })
  return NextResponse.json({ ok: true, venueSlug: card.venue_slug, venueName, cents: card.amount_cents })
}
