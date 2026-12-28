import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { createServerClient } from '@/lib/supabase-server'
import OnboardingFlow from '@/components/onboarding/OnboardingFlow'
import { areaFromRequest } from '@/lib/your-area-server'
import { liveClubSlugs } from '@/lib/live-clubs'
import { INVITE_COOKIE, joinPathFor, safeNext } from '@/lib/return-to'
import { CLUB_COOKIE, bookPathForCookie } from '@/lib/club-link'
import { recordReferral } from '@/lib/ideas-server'

export const metadata = { title: 'Welcome' }

export default async function OnboardingPage({ searchParams }: { searchParams: { next?: string } }) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) {
    redirect('/auth/login')
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('onboarding_completed, full_name, avatar_url')
    .eq('id', session!.user.id)
    .single()

  if (profile?.onboarding_completed) {
    redirect(safeNext(searchParams?.next) ?? joinPathFor(cookies().get(INVITE_COOKIE)?.value) ?? bookPathForCookie(cookies().get(CLUB_COOKIE)?.value) ?? '/')
  }

  // Bring a friend: a sign-up from a friend's link is saved once, while that club runs the idea.
  const meta = session!.user.user_metadata ?? {}
  if (typeof meta.ref_by === 'string' && typeof meta.ref_club === 'string') await recordReferral(meta.ref_by, meta.ref_club, session!.user.id).catch(() => null)
  // The mobile from the sign-up form (Google sign-ins have none, so they get the mobile step).
  const signupMobile = typeof session!.user.user_metadata?.phone === 'string' ? session!.user.user_metadata.phone as string : null
  return <OnboardingFlow userId={session!.user.id} defaultName={profile?.full_name ?? ''} signupMobile={signupMobile} hasPhoto={!!(profile as any)?.avatar_url} liveSlugs={await liveClubSlugs()} area={(({ country, city }) => ({ country, city }))(areaFromRequest(null))} />
}
