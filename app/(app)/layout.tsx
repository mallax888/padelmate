import { redirect } from 'next/navigation'
import LaunchHome from '@/components/ui/LaunchHome'
import { createServerClient } from '@/lib/supabase-server'
import { cookies } from 'next/headers'
import Navbar from '@/components/ui/Navbar'
import { createAdminClient } from '@/lib/supabase-admin'
import { isPlatformAdmin, splitOn } from '@/lib/club-access'
import { VIEW_COOKIE, modesFor, resolveViewMode } from '@/lib/view-mode'

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    redirect('/auth/login')
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('onboarding_completed, role, managed_venue_slug, managed_country')
    .eq('id', session!.user.id)
    .single()

  if (profile && !profile.onboarding_completed) {
    redirect('/onboarding')
  }
  // Everyone has a mobile (it is asked for when they join). An account from before then is asked once, here, before the app.
  {
    const { data: ph, error: phErr } = await (createAdminClient() as any).from('profiles').select('phone').eq('id', session!.user.id).maybeSingle()
    if (profile && !phErr && ph && !ph.phone) redirect('/add-mobile')
  }

  // "Can see today's money" (database 056), for a manager's Money tab. Read on its own so the app works before that change.
  let managerMoney = false
  if ((profile as any)?.role === 'staff') {
    const { data: m, error } = await (createAdminClient() as any).from('profiles').select('sees_money').eq('id', session!.user.id).single()
    managerMoney = !error && !!m?.sees_money
  }

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-base)' }}>
      <LaunchHome />
      <Navbar viewMode={resolveViewMode((profile as any)?.role, cookies().get(VIEW_COOKIE)?.value, splitOn())} modes={modesFor((profile as any)?.role, splitOn())} managerMoney={managerMoney} isPlatform={isPlatformAdmin({ role: (profile as any)?.role, reach: { venueSlug: (profile as any)?.managed_venue_slug ?? null, country: (profile as any)?.managed_venue_slug ? null : (profile as any)?.managed_country ?? null }, email: session!.user.email ?? null })} />
      {/* md:ml offsets the fixed desktop sidebar; the inner wrapper keeps the
          content width, centred on every screen so no page sits to one side, however wide it is. */}
      <main className="md:ml-[220px] px-3 sm:px-4 md:px-8 pt-6 pb-[calc(84px+env(safe-area-inset-bottom))] md:pb-6 overflow-x-hidden">
        <div className="max-w-[1100px] mx-auto">
          {children}
        </div>
      </main>
    </div>
  )
}
