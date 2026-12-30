import { redirect } from 'next/navigation'
import LaunchHome from '@/components/ui/LaunchHome'
import { createServerClient } from '@/lib/supabase-server'
import { cookies, headers } from 'next/headers'
import Navbar from '@/components/ui/Navbar'
import { createAdminClient } from '@/lib/supabase-admin'
import { isPlatformAdmin, splitOn } from '@/lib/club-access'
import { launchChecklistOpen } from '@/lib/launch-checklist-server'
import { VIEW_COOKIE, modesFor, resolveViewMode, isAdminView } from '@/lib/view-mode'
import { switcherView } from '@/lib/multi-club-server'
import ClubSwitcher from '@/components/club/ClubSwitcher'
import { safeNext } from '@/lib/return-to'
import ViewSwitchedNote from '@/components/ui/ViewSwitchedNote'

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    // Back to the page they were opening once they've logged in (a link in a message, say), not just Home.
    const opened = safeNext(headers().get('x-pathname'))
    redirect(opened && opened !== '/' ? `/auth/login?next=${encodeURIComponent(opened)}` : '/auth/login')
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('onboarding_completed, role, managed_venue_slug, managed_country')
    .eq('id', session!.user.id)
    .single()

  if (profile && !profile.onboarding_completed) {
    // …and on to the page they were opening afterwards.
    const opened = safeNext(headers().get('x-pathname'))
    redirect(opened && opened !== '/' && opened !== '/home' ? `/onboarding?next=${encodeURIComponent(opened)}` : '/onboarding')
  }

  // "Sees the money" (database 056, on from the start since 085), for a manager's Money tab. Read on its own so the app works before that change.
  let managerMoney = (profile as any)?.role === 'admin' // an investor in Manager view sees what a manager does
  if ((profile as any)?.role === 'staff') {
    const { data: m, error } = await (createAdminClient() as any).from('profiles').select('sees_money').eq('id', session!.user.id).single()
    managerMoney = !error && !!m?.sees_money
  }

  const viewMode = resolveViewMode((profile as any)?.role, cookies().get(VIEW_COOKIE)?.value, splitOn())
  // Several clubs (072): the club row at the top of the club pages, in Manager or Investor view.
  const clubs = viewMode !== 'player'
    ? await switcherView(createAdminClient() as any, { id: session!.user.id, role: (profile as any)?.role, managedVenue: (profile as any)?.managed_venue_slug ?? null }).catch(() => null)
    : null
  // An investor in Manager view sees just their clubs: no money leaderboard, no adding clubs.
  const switcher = clubs && viewMode !== 'owner' ? { ...clubs, investor: false, pending: [] } : clubs

  const isPlatform = isPlatformAdmin({ role: (profile as any)?.role, reach: { venueSlug: (profile as any)?.managed_venue_slug ?? null, country: (profile as any)?.managed_venue_slug ? null : (profile as any)?.managed_country ?? null }, email: session!.user.email ?? null })
  const launchOpen = isPlatform ? await launchChecklistOpen() : false

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-base)' }}>
      <LaunchHome />
      <ViewSwitchedNote />
      <Navbar viewMode={viewMode} modes={[...modesFor((profile as any)?.role, splitOn()), ...(isPlatform ? ['admin' as const] : [])]} managerMoney={managerMoney} isPlatform={isPlatform} launchOpen={launchOpen} adminView={isAdminView(cookies().get(VIEW_COOKIE)?.value, isPlatform)} />
      {/* md:ml offsets the fixed desktop sidebar; the inner wrapper keeps the
          content width, centred on every screen so no page sits to one side, however wide it is. */}
      <main className="md:ml-[220px] px-3 sm:px-4 md:pl-[52px] md:pr-8 pt-6 pb-[calc(84px+env(safe-area-inset-bottom))] md:pb-6 overflow-x-hidden">
        <div className="max-w-[1100px] mx-auto">
          {switcher && <ClubSwitcher view={switcher} />}
          {children}
        </div>
      </main>
    </div>
  )
}
