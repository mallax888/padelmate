import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { createCheckout, paymentTarget } from '@/lib/club-payments'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { getVenue } from '@/lib/venues'
import { getAppUrl } from '@/lib/env'
import { isClubLive } from '@/lib/live-clubs'
import { syncClubs } from '@/lib/clubs-sync'

// Buy a pack: paid by card to the club, like a booking. What it costs and gives is the club's own, read here, never what
// the browser says. The credit lands when the payment does (stripe webhook).
export async function POST(request: Request) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { packId } = await request.json().catch(() => ({}))
  if (typeof packId !== 'string' || !/^[0-9a-f-]{36}$/i.test(packId)) return NextResponse.json({ error: 'Pick a pack' }, { status: 400 })
  const admin = createAdminClient() as any
  const { data: pack } = await admin.from('wallet_packs').select('id, venue_slug, pay_cents, credit_cents, is_on').eq('id', packId).maybeSingle()
  if (!pack?.is_on || !(await isClubLive(pack.venue_slug))) return NextResponse.json({ error: 'That pack isn\u2019t on sale any more. Pick another one.' }, { status: 400 })
  const currency = currencyForVenueSlug(pack.venue_slug), pay = Number(pack.pay_cents), credit = Number(pack.credit_cents)
  try {
    const checkout = await createCheckout({
      payment_method_types: ['card'], mode: 'payment',
      line_items: [{ price_data: { currency, product_data: { name: `Padel Wallet pack — ${getVenue(pack.venue_slug).name}`, description: `${formatPrice(credit / 100, currency)} to play with` }, unit_amount: pay }, quantity: 1 }],
      success_url: `${getAppUrl(request)}/wallet?pack=done`, cancel_url: `${getAppUrl(request)}/wallet`,
      metadata: { type: 'wallet_pack', userId: session.user.id, venueSlug: pack.venue_slug, creditCents: String(credit) },
    }, await paymentTarget(admin, pack.venue_slug, pay))
    return NextResponse.json({ url: checkout.url })
  } catch (err: any) { return NextResponse.json({ error: err?.message ?? 'Could not open the payment' }, { status: 500 }) }
}
