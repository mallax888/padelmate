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
import SidePanelLayout, { PanelCard } from '@/components/ui/SidePanelLayout'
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
    <div>
      <PageTitle sub="Book a coach. The court is booked with the lesson.">Lessons</PageTitle>
      <SidePanelLayout anchor="[data-testid=lesson-coach], [data-testid=lessons-none]" panel={<>
        <PanelCard title="How lessons work" testId="lessons-how">
          <ol className="text-[13.5px] leading-relaxed list-decimal pl-4 space-y-1" style={{ color: 'var(--text-muted)' }}>
            <li>Pick a coach and how long.</li>
            <li>Choose a time when they and a court are both free.</li>
            <li>Pay by card. The court is booked with the lesson.</li>
          </ol>
        </PanelCard>
        {rule && (
          <PanelCard title="If plans change">
            <p className="text-[13.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>{freeUntilLine(rule)}. {afterText(rule)}</p>
          </PanelCard>
        )}
      </>}>
        <LessonsFlow clubs={clubs} club={club} clubName={getVenue(club).name} coaches={coaches} today={venueClock(club, Date.now()).date}
          currency={currencyForVenueSlug(club)} cancelLine={rule ? `${freeUntilLine(rule)}. ${afterText(rule)}` : ''} />
      </SidePanelLayout>
    </div>
  )
}
