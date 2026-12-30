import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { getVenue } from '@/lib/venues'
import { normalGiftCode } from '@/lib/gift-cards'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import AuthShell from '@/components/auth/AuthShell'
import GiftRedeem from '@/components/gift/GiftRedeem'
import { syncClubs } from '@/lib/clubs-sync'

export const metadata = { title: 'Your gift card' }
export const dynamic = 'force-dynamic'

// Where the gift card email's button goes. Outside the (app) group on purpose, like an invite link: the person
// opening it may not have an account yet, and should see the card before being asked to make one.
export default async function RedeemPage({ searchParams }: { searchParams?: { code?: string } }) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const code = normalGiftCode(searchParams?.code)
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  const here = `/gift/redeem?code=${encodeURIComponent(code ?? '')}`
  if (session) {
    const { data: profile } = await supabase.from('profiles').select('onboarding_completed').eq('id', session.user.id).single()
    if (profile && !profile.onboarding_completed) redirect(`/onboarding?next=${encodeURIComponent(here)}`)
  }
  const { data: card } = code
    ? await (createAdminClient() as any).from('gift_cards').select('code, venue_slug, amount_cents, buyer_name, message, status, expires_on, redeemed_by').eq('code', code).maybeSingle()
    : { data: null }

  if (!card || card.status !== 'paid') {
    return (
      <AuthShell title={code ? "We can't find that gift card" : 'Got a gift card code?'} subtitle={code ? "Check the link in the email, or type the code on Padel Wallet once you're signed in." : 'Type it on Padel Wallet once you\'re signed in, and it comes off your next booking.'}>
        <a href="/wallet" className="btn-main btn-main-lime" style={{ borderRadius: 16 }}>Go to Padel Wallet</a>
      </AuthShell>
    )
  }
  const venue = getVenue(card.venue_slug)
  const amount = formatPrice(card.amount_cents / 100, currencyForVenueSlug(card.venue_slug))
  const from = card.buyer_name?.trim() || 'A friend'
  const state = !card.redeemed_by ? 'open' : session && card.redeemed_by === session.user.id ? 'mine' : 'taken'
  const next = `${here}&club=${card.venue_slug}`
  return (
    <AuthShell title={`${from} sent you padel`} subtitle={`${amount} to play at ${venue.name}.`} club={venue.name}>
      <GiftRedeem code={card.code} amount={amount} club={venue.name} venueSlug={card.venue_slug} from={from} message={card.message}
        expiresOn={card.expires_on} signedIn={!!session} state={state} next={next} />
    </AuthShell>
  )
}
