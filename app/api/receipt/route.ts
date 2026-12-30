import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { accountForIntent } from '@/lib/club-payments'
import { stripe } from '@/lib/stripe'
import { getAppUrl } from '@/lib/env'

export const dynamic = 'force-dynamic'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The Receipt link on a booking: sends the person who paid to their own receipt page at Stripe, which needs no Stripe
// log in. Only the booker's own booking; anything that can't be found goes back to My bookings, which says so.
export async function GET(request: NextRequest) {
  const home = getAppUrl(request), id = new URL(request.url).searchParams.get('booking') ?? ''
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return NextResponse.redirect(`${home}/auth/login?next=${encodeURIComponent('/mybookings')}`)
  const none = () => NextResponse.redirect(`${home}/mybookings?receipt=none`)
  if (!UUID.test(id)) return none()
  const { data: b } = await createAdminClient().from('bookings').select('user_id, stripe_payment_id').eq('id', id).maybeSingle()
  const intentId = (b as any)?.stripe_payment_id as string | null
  if (!b || (b as any).user_id !== session.user.id || !intentId) return none()
  try {
    const account = await accountForIntent(intentId)
    const intent: any = await stripe.paymentIntents.retrieve(intentId, { expand: ['latest_charge'] }, account ? { stripeAccount: account } : undefined)
    const url = typeof intent.latest_charge === 'object' ? intent.latest_charge?.receipt_url : null
    if (typeof url === 'string' && url.startsWith('https://')) return NextResponse.redirect(url)
  } catch (err) { console.error('Could not open a receipt', id, err instanceof Error ? err.message : err) }
  return none()
}
