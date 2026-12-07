import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import QRCode from 'qrcode'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { VENUES, getVenue } from '@/lib/venues'
import { pickAdminClub } from '@/lib/admin-club-server'
import { isManagerRole, isOwnerRole } from '@/lib/view-mode'
import { clubLinkUrl, deskSheetPath, posterPath, shortLink } from '@/lib/club-link'
import { isClubLive } from '@/lib/live-clubs'
import { loadClubAccount, feeOf } from '@/lib/club-payments'
import { feeText } from '@/lib/fee-changes'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { firstWeek, moneyExample } from '@/lib/starter-pack'
import { loadStarterState } from '@/lib/starter-pack-server'
import StarterPack from '@/components/admin/StarterPack'

export const metadata = { title: 'Starter pack' }
export const dynamic = 'force-dynamic'

// The club's starter pack. Owners and managers; "How money works" is the owner's only.
export default async function StarterPage({ searchParams }: { searchParams?: { venue?: string } }) {
  const caller = await loadTeamCaller()
  if (!caller || !isManagerRole(caller.role)) redirect('/')
  const clubs = VENUES.filter(v => covers(caller.reach, { kind: 'club', venueSlug: v.slug })).map(v => ({ slug: v.slug, name: v.name }))
  if (!clubs.length) redirect('/admin/today')
  const slug = await pickAdminClub(clubs.map(c => c.slug), { wanted: searchParams?.venue, managed: caller.reach.venueSlug, home: caller.homeVenueSlug })
  const owner = isOwnerRole(caller.role)
  const admin = createAdminClient() as any
  const host = headers().get('host')
  const origin = process.env.NEXT_PUBLIC_APP_URL || (host ? `https://${host}` : '')
  const link = clubLinkUrl(origin, slug)
  const [qr, live, state, account] = await Promise.all([
    QRCode.toString(link, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }),
    isClubLive(slug),
    loadStarterState(admin, slug),
    owner ? loadClubAccount(admin, slug) : Promise.resolve(null),
  ])
  const currency = currencyForVenueSlug(slug)
  const sign = currency === 'zar' ? 'R' : '$'
  const fee = feeOf(account)
  const ex = moneyExample({ paidCents: 8000, fee, currency })
  const $ = (c: number) => formatPrice(c / 100, currency)
  return (
    <StarterPack
      clubs={clubs} venue={{ slug, name: getVenue(slug).name }} link={link} short={shortLink(origin, slug)} live={live}
      qrSvg={qr.replace('<svg ', '<svg style="width:100%;height:100%;display:block" ')}
      posters={{ dark: posterPath(slug, 'dark'), light: `/c/${slug}/poster?look=light`, a5: `/c/${slug}/poster?look=dark&size=a5`, desk: deskSheetPath(slug) }}
      steps={firstWeek({ owner, auto: state.auto, ticked: state.ticked })} ready={state.ready}
      money={owner ? { paid: $(ex.paid), fee: $(ex.fee), stripe: `~${$(ex.stripe)}`, toClub: `~${$(ex.toClub)}`, feeText: feeText(fee, sign) } : null}
    />
  )
}
