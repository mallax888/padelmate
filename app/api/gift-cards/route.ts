import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { createCheckout, paymentTarget } from '@/lib/club-payments'
import { currencyForVenueSlug } from '@/lib/currency'
import { getVenue, VENUES } from '@/lib/venues'
import { getAppUrl } from '@/lib/env'
import { isClubLive } from '@/lib/live-clubs'
import { venueClock } from '@/lib/today'
import { christmasFor, tidyEmail, validGiftAmount } from '@/lib/gift-cards'
import { giftBalances, giftClubsOff, giftTablesMissing, makeGiftCode } from '@/lib/gift-cards-server'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

// The signed-in player's gift credit, per club.
export async function GET() {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const balances = await giftBalances(createAdminClient(), session.user.id)
  return NextResponse.json({ balances: balances.map(b => ({ ...b, venueName: getVenue(b.venueSlug).name })) })
}

// Buy a gift card: it is made unpaid, then paid by card on Stripe (to the club, like a booking). The webhook marks it
// paid and sends it, now or on the day chosen.
export async function POST(request: Request) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const body = await request.json().catch(() => ({}))

  const venueSlug = String(body.venueSlug ?? '')
  if (!VENUES.some(v => v.slug === venueSlug) || !(await isClubLive(venueSlug))) return NextResponse.json({ error: 'Pick a club' }, { status: 400 })
  if ((await giftClubsOff(createAdminClient())).has(venueSlug)) return NextResponse.json({ error: 'That club isn’t selling gift cards right now' }, { status: 400 })
  const amount = validGiftAmount(body.amount)
  if (amount === null) return NextResponse.json({ error: 'Pick an amount between $5 and $1,000' }, { status: 400 })
  const toName = String(body.toName ?? '').trim().slice(0, 60)
  const toEmail = tidyEmail(String(body.toEmail ?? '')).slice(0, 200)
  const message = String(body.message ?? '').trim().slice(0, 300) || null
  if (!toName) return NextResponse.json({ error: 'Who is it for?' }, { status: 400 })
  if (!EMAIL.test(toEmail)) return NextResponse.json({ error: 'That email doesn’t look right' }, { status: 400 })

  // When it arrives: now, Christmas morning, or a day of the buyer's choosing (within a year).
  const today = venueClock(venueSlug, Date.now()).date
  let sendOn: string | null = null
  if (body.when === 'christmas') {
    sendOn = christmasFor(today)
    if (!sendOn) return NextResponse.json({ error: 'Christmas has been. Pick a day instead.' }, { status: 400 })
  } else if (body.when === 'day') {
    const d = String(body.sendOn ?? '')
    const yearOn = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`
    if (!DATE.test(d) || d < today || d > yearOn) return NextResponse.json({ error: 'Pick a day from today to a year away' }, { status: 400 })
    sendOn = d > today ? d : null
  }

  const admin = createAdminClient() as any
  const { data: buyer } = await admin.from('profiles').select('full_name, nickname').eq('id', session.user.id).maybeSingle()
  const buyerName = (buyer?.full_name ?? buyer?.nickname ?? '').trim().split(/\s+/)[0] || null
  const cents = amount * 100
  let card: any = null
  for (let i = 0; i < 3 && !card; i++) {
    const { data, error } = await admin.from('gift_cards').insert({
      code: makeGiftCode(), venue_slug: venueSlug, amount_cents: cents, currency: currencyForVenueSlug(venueSlug),
      buyer_id: session.user.id, buyer_name: buyerName, to_name: toName, to_email: toEmail, message, send_on: sendOn,
    }).select('id, code').single()
    if (giftTablesMissing(error)) return NextResponse.json({ error: 'Gift cards aren’t switched on yet' }, { status: 503 })
    if (error && error.code !== '23505') return NextResponse.json({ error: error.message }, { status: 500 })
    card = data
  }
  if (!card) return NextResponse.json({ error: 'Please try again' }, { status: 500 })

  const venue = getVenue(venueSlug)
  try {
    const target = await paymentTarget(admin, venueSlug, cents)
    const checkout = await createCheckout({
      payment_method_types: ['card'],
      line_items: [{ price_data: { currency: currencyForVenueSlug(venueSlug), product_data: { name: `Gift card — ${venue.name}`, description: `For ${toName}` }, unit_amount: cents }, quantity: 1 }],
      mode: 'payment',
      success_url: `${getAppUrl(request)}/gift?sent=${encodeURIComponent(card.code)}`,
      cancel_url: `${getAppUrl(request)}/gift?club=${venueSlug}`,
      metadata: { type: 'gift_card', giftCardId: card.id, userId: session.user.id },
    }, target)
    await admin.from('gift_cards').update({ stripe_session_id: checkout.id }).eq('id', card.id)
    return NextResponse.json({ url: checkout.url })
  } catch (err: any) {
    await admin.from('gift_cards').update({ status: 'cancelled' }).eq('id', card.id)
    return NextResponse.json({ error: err?.message ?? 'Could not open the payment' }, { status: 500 })
  }
}
