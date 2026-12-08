import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { mobileExample, countryForSlug } from '@/lib/phone'
import AddMobileForm from './AddMobileForm'

export const metadata = { title: 'Add your mobile' }

// Everyone gives a mobile when they join. Accounts made before that was asked land here once, at log in, instead of a
// card on Home: one box, then on to the app. Nobody with a number ever sees it.
export default async function AddMobilePage({ searchParams }: { searchParams: { next?: string } }) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) redirect('/auth/login')
  const { data: me } = await (createAdminClient() as any).from('profiles').select('phone, home_venue_slug').eq('id', session!.user.id).maybeSingle()
  const next = typeof searchParams?.next === 'string' && searchParams.next.startsWith('/') && !searchParams.next.startsWith('//') ? searchParams.next : '/'
  if (!me || me.phone) redirect(next)
  return <AddMobileForm example={mobileExample(countryForSlug(me.home_venue_slug))} next={next} />
}
