import { redirect } from 'next/navigation'
import { keepClubAccountsOut } from '@/lib/club-guard'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { VENUES } from '@/lib/venues'
import { venueClock } from '@/lib/today'
import FindMe from '@/components/findgame/FindMe'

export const metadata = { title: 'Find me a game' }

export default async function FindMePage() {
  const supabase = createServerClient()
  await keepClubAccountsOut(supabase, '/find-a-game/me')
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) redirect('/auth/login')
  const admin = createAdminClient() as any
  const [{ data: me }, { data: cts }] = await Promise.all([
    admin.from('profiles').select('home_venue_slug, skill_rating').eq('id', session.user.id).maybeSingle(),
    admin.from('courts').select('venue_slug').eq('is_active', true),
  ])
  const withCourts = new Set(((cts ?? []) as any[]).map(c => c.venue_slug as string))
  const home = me?.home_venue_slug ?? null
  // Clubs in the player's own region (all of them when we don't know their club yet).
  const region = home ? VENUES.find(v => v.slug === home)?.region ?? null : null
  const clubs = VENUES.filter(v => withCourts.has(v.slug) && (!region || v.region === region)).map(v => ({ slug: v.slug, name: v.name }))
  const clock = venueClock(home ?? clubs[0]?.slug ?? VENUES[0].slug, Date.now())
  return <FindMe today={clock.date} nowMinutes={clock.minutes} clubs={clubs} home={home} level={me?.skill_rating != null ? Number(me.skill_rating) : null} />
}
