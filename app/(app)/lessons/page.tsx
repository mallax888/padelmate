import { keepClubAccountsOut } from '@/lib/club-guard'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { liveClubSlugs } from '@/lib/live-clubs'
import { getVenue, VENUES } from '@/lib/venues'
import { venueClock } from '@/lib/today'
import { currencyForVenueSlug } from '@/lib/currency'
import { loadCoaches } from '@/lib/lessons-server'
import { loadRule } from '@/lib/cancellation-server'
import { afterText, freeUntilLine } from '@/lib/cancellation-rules'
import PageTitle from '@/components/ui/PageTitle'
import LessonsFlow from '@/components/lessons/LessonsFlow'

export const metadata = { title: 'Lessons' }
export const dynamic = 'force-dynamic'

// Lessons: a club's coaches, then a time and payment (components/lessons/LessonsFlow). Opens on ?club=, else the
// player's own club, else the first live club with coaches.
export default async function LessonsPage({ searchParams }: { searchParams?: { club?: string } }) {
  const supabase = createServerClient()
  await keepClubAccountsOut(supabase, '/lessons')
  const { data: { session } } = await supabase.auth.getSession()
  const admin = createAdminClient() as any
  const { data: me } = await admin.from('profiles').select('home_venue_slug').eq('id', session!.user.id).maybeSingle()
  const live = await liveClubSlugs()
  const clubs = VENUES.filter(v => live.includes(v.slug)).map(v => ({ slug: v.slug, name: v.name }))
  const club = [searchParams?.club, me?.home_venue_slug].find(s => s && live.includes(s)) ?? clubs[0]?.slug ?? 'auckland-takapuna'
  const coaches = (await loadCoaches(admin, club)) ?? []
  const rule = await loadRule(admin, club).catch(() => null)
  return (
    <div className="max-w-[560px] mx-auto">
      <PageTitle sub="Book a coach. The court is booked with the lesson.">Lessons</PageTitle>
      <LessonsFlow clubs={clubs} club={club} clubName={getVenue(club).name} coaches={coaches} today={venueClock(club, Date.now()).date}
        currency={currencyForVenueSlug(club)} cancelLine={rule ? `${freeUntilLine(rule)}. ${afterText(rule)}` : ''} />
    </div>
  )
}
