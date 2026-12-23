import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { createServerClient } from '@/lib/supabase-server'
import { splitOn, isPlatformAdmin } from '@/lib/club-access'
import Landing from '@/components/marketing/Landing'
import { VIEW_COOKIE, homePathFor, isManagerRole, resolveViewMode, isAdminView, ADMIN_HOME } from '@/lib/view-mode'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadRunBy } from '@/lib/owner-start-server'
import { modeForRunBy } from '@/lib/owner-start'
import { COVER_SKIP_COOKIE, showCover } from '@/lib/cover'

export default async function Home() {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (session) {
    // Players go to booking; managers go to their Today screen unless they
    // have chosen to look at the app as a player.
    const { data: profile } = await supabase.from('profiles').select('role, managed_venue_slug, managed_country, home_venue_slug').eq('id', session.user.id).single()
    const role = (profile as any)?.role
    const remembered = cookies().get(VIEW_COOKIE)?.value
    // Owners and managers open on the cover page (Player, Manager, Owner) unless they chose to skip it.
    if (showCover(role, cookies().get(COVER_SKIP_COOKIE)?.value)) redirect('/start')
    // An owner who runs the desk themselves (their set-up answer, database 059) opens on Today until they pick a mode.
    if (role === 'admin' && !remembered) {
      const club = (profile as any)?.managed_venue_slug ?? (profile as any)?.home_venue_slug
      if (club && (await loadRunBy(createAdminClient() as any, club)).runBy === 'me') redirect(homePathFor(modeForRunBy('me')))
    }
    const mode = resolveViewMode(role, remembered, splitOn())
    // Platform admins who last looked at Admin open on Clubs and fees.
    if (isAdminView(remembered, isPlatformAdmin({ role, reach: { venueSlug: (profile as any)?.managed_venue_slug ?? null, country: (profile as any)?.managed_venue_slug ? null : (profile as any)?.managed_country ?? null }, email: session.user.email ?? null }))) redirect(ADMIN_HOME)
    // Players open on the court page (LET'S PLAY), with their next game at the bottom; it leads to Home.
    redirect(mode === 'player' && !isManagerRole(role) ? '/play' : homePathFor(mode))
  }

  return <Landing />
}
