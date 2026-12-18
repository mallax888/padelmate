import { redirect } from 'next/navigation'
import { keepClubAccountsOut } from '@/lib/club-guard'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { VENUES } from '@/lib/venues'
import { distanceKm } from '@/lib/nearby'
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
  // Every club with courts, nearest first from the home club (the player's own region first when we can't measure).
  // The form shows the nearest few as chips and the rest behind "More clubs".
  const homeV = home ? VENUES.find(v => v.slug === home) ?? null : null
  const clubs = VENUES.filter(v => withCourts.has(v.slug)).map(v => ({
    slug: v.slug, name: v.name,
    km: homeV?.lat != null && homeV?.lng != null && v.lat != null && v.lng != null ? distanceKm({ lat: homeV.lat, lng: homeV.lng }, { lat: v.lat, lng: v.lng }) : null,
    place: placeOf(v.address, v.region),
    sameRegion: !homeV || v.region === homeV.region,
  })).sort((a, b) => (a.slug === home ? -1 : b.slug === home ? 1 : 0) || Number(b.sameRegion) - Number(a.sameRegion) || (a.km ?? 1e9) - (b.km ?? 1e9) || a.name.localeCompare(b.name))
    .map(({ sameRegion: _s, ...c }) => c)
  const clock = venueClock(home ?? clubs[0]?.slug ?? VENUES[0].slug, Date.now())
  return <FindMe today={clock.date} nowMinutes={clock.minutes} clubs={clubs} home={home} level={me?.skill_rating != null ? Number(me.skill_rating) : null} />
}

// The suburb or town for a club, from its address: "69 Merton Road, St Johns, Auckland" → "St Johns".
function placeOf(address: string, region: string): string {
  const parts = address.split(',').map(x => x.replace(/\s*\d{4}$/, '').trim()).filter(Boolean)
  const last = parts[parts.length - 1] ?? region
  const isCity = last.toLowerCase() === region.toLowerCase() || /^(auckland|wellington|christchurch|hamilton|tauranga|dunedin|sydney|melbourne|brisbane|perth|adelaide|cape town|johannesburg|durban|pretoria)$/i.test(last)
  const before = parts[parts.length - 2]
  return isCity && before && !/^\d/.test(before) ? before : last
}
