import { keepClubAccountsOut } from '@/lib/club-guard'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { liveClubSlugs } from '@/lib/live-clubs'
import { getVenue, VENUES } from '@/lib/venues'
import { venueClock } from '@/lib/today'
import { christmasFor, normalGiftCode } from '@/lib/gift-cards'
import { giftBalances, giftClubsOff } from '@/lib/gift-cards-server'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import PageHero from '@/components/ui/PageHero'
import GiftBuy from '@/components/gift/GiftBuy'
import GiftShare from '@/components/gift/GiftShare'
import GiftCardFace from '@/components/gift/GiftCardFace'
import { AddGiftCode, GiftBalances } from '@/components/gift/GiftWallet'

export const metadata = { title: 'Gift cards' }
import SidePanelLayout, { PanelCard } from '@/components/ui/SidePanelLayout'
export const dynamic = 'force-dynamic'

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null

// Gift cards: give padel (buy one for a friend), the gift credit you have, and a box to add a card by its code.
export default async function GiftPage({ searchParams }: { searchParams?: { [key: string]: string | string[] | undefined } }) {
  const supabase = createServerClient()
  await keepClubAccountsOut(supabase, '/gift')
  const { data: { session } } = await supabase.auth.getSession()
  const admin = createAdminClient() as any
  const { data: me } = await admin.from('profiles').select('home_venue_slug').eq('id', session!.user.id).maybeSingle()

  const off = await giftClubsOff(admin)
  // The player's own club: their home club, else the club of their next game. If it has gift cards off, the page says
  // so, so the other clubs on offer aren't mistaken for it.
  const { data: nextBk } = await admin.from('bookings').select('date, courts(venue_slug)').eq('user_id', session!.user.id).eq('status', 'confirmed')
    .gte('date', new Date().toISOString().slice(0, 10)).order('date').limit(1).maybeSingle()
  const ownClub: string | null = me?.home_venue_slug ?? (nextBk as any)?.courts?.venue_slug ?? null
  const ownOff = !!ownClub && off.has(ownClub)
  const live = new Set((await liveClubSlugs()).filter(s => !off.has(s)))
  const clubs = VENUES.filter(v => live.has(v.slug)).map(v => ({ slug: v.slug, name: v.name }))
  const wanted = one(searchParams?.club)
  const initialClub = [wanted, me?.home_venue_slug].find(s => s && live.has(s)) ?? clubs[0]?.slug ?? ''
  const today = venueClock(initialClub || 'auckland-takapuna', Date.now()).date

  // Back from paying: the card that was just bought.
  const sentCode = normalGiftCode(one(searchParams?.sent))
  const { data: sent } = sentCode
    ? await admin.from('gift_cards').select('code, venue_slug, amount_cents, to_name, to_email, send_on, buyer_id').eq('code', sentCode).maybeSingle()
    : { data: null }
  const justBought = sent && sent.buyer_id === session!.user.id ? sent : null

  const balances = (await giftBalances(admin, session!.user.id)).map(b => ({ ...b, venueName: getVenue(b.venueSlug).name }))

  return (
    <div>
      <PageHero kicker="Gift cards" title={['Give', 'padel']} lead="A gift card to play at a club. Lasts 3 years." />
      <SidePanelLayout anchor="[data-testid=gift-buy-card]" panel={<>
        <PanelCard title="Your Padel Wallet" testId="gift-wallet">
          {balances.length
            ? <GiftBalances lines={balances} />
            : <p className="text-[13.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>None yet. When someone gives you padel, it shows here and comes off your bookings at that club.</p>}
        </PanelCard>
        <PanelCard title="Have a gift card code?">
          <AddGiftCode />
        </PanelCard>
      </>}>
      {justBought && (
        <div className="rounded-[18px] p-4 mb-5" data-testid="gift-bought" style={{ background: 'var(--brand-green-muted)', border: '1px solid rgba(34,176,108,.45)' }}>
          <div className="text-[15px] font-extrabold" style={{ color: 'var(--text-primary)' }}>
            ✓ {justBought.send_on ? `It's paid. ${justBought.to_name} gets it by email on the morning of ${new Intl.DateTimeFormat('en-NZ', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(justBought.send_on + 'T00:00:00Z'))}.` : `Sent to ${justBought.to_name}.`}
          </div>
          <div className="text-[13px] mt-1 mb-3" style={{ color: 'var(--text-muted)' }}>We email the card to {justBought.to_email}. Want to hand it over yourself? Send it on WhatsApp or copy the link.</div>
          <GiftCardFace small amount={formatPrice(justBought.amount_cents / 100, currencyForVenueSlug(justBought.venue_slug))} club={getVenue(justBought.venue_slug).name} code={justBought.code} />
          <GiftShare code={justBought.code} toName={justBought.to_name ?? 'there'} club={getVenue(justBought.venue_slug).name}
            amount={formatPrice(justBought.amount_cents / 100, currencyForVenueSlug(justBought.venue_slug))} />
        </div>
      )}
      {ownOff && (
        <p className="rounded-[16px] px-4 py-3 mb-4 text-[13.5px]" data-testid="gift-own-off" style={{ background: 'var(--amber-muted)', border: '1px solid rgba(245,158,11,.45)', color: 'var(--text-primary)' }}>
          {getVenue(ownClub!).name} isn&apos;t selling gift cards right now.{clubs.length > 0 ? ' These clubs are:' : ''}
        </p>
      )}
      {clubs.length > 0
        // The buying form sits in a card like everything else, and ends level with the side column.
        ? <div className="rounded-[22px] p-5" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }} data-testid="gift-buy-card" data-panel-end>
            <GiftBuy clubs={clubs} initialClub={initialClub} today={today} christmas={christmasFor(today)} />
          </div>
        : <p className="text-sm" style={{ color: 'var(--text-muted)' }}>No club is selling gift cards right now.</p>}
      </SidePanelLayout>
    </div>
  )
}
