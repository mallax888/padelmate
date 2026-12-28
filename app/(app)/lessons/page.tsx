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
import PageHero from '@/components/ui/PageHero'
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
      <PageHero kicker={getVenue(club).name} title={['Book a', 'coach']} lead="Pick a coach and a time. The court is booked with the lesson." />
      <SidePanelLayout anchor="[data-testid=lesson-coach], [data-testid=lessons-none]" panel={<>
        <PanelCard title="How lessons work" testId="lessons-how">
          <ol className="flex flex-col gap-2.5" style={{ color: 'var(--text-primary)' }}>
            {['Pick a coach and how long', 'Choose a time you are both free', 'Pay, and the court is booked'].map((t, i) => (
              <li key={t} className="flex items-center gap-2.5 text-[14px] font-semibold">
                <span aria-hidden className="shrink-0 w-6 h-6 rounded-full grid place-items-center text-[12px] font-black" style={{ background: '#d4f53c', color: '#17240a' }}>{i + 1}</span>{t}
              </li>
            ))}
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
