import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { clearOldPhotos } from '@/lib/ball-boy-server'
import { tellPlanEnded } from '@/lib/club-plans'
import { remindPlansEnding } from '@/lib/plan-renewal-server'
import { getAppUrl } from '@/lib/env'
import { syncClubs } from '@/lib/clubs-sync'

// Paying for a membership only ever set profiles.membership_tier with no
// expiry -- membership_subscriptions (started_at/ends_at) was defined in
// the schema from day one but nothing ever read or wrote it, so a "1 month"
// membership silently lasted forever until someone manually downgraded it.
// The webhook now records a real started_at/ends_at per payment (see
// /api/stripe-webhook); this is the other half -- actually lapsing it once
// that month is up, same as /api/membership/downgrade does for a
// user-initiated downgrade, just on a schedule instead of on request.
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) {
    console.error('CRON_SECRET is not set on this deployment — the membership expiry cron cannot run')
    return NextResponse.json({ error: 'Server misconfigured: CRON_SECRET is not set' }, { status: 500 })
  }
  const auth = request.headers.get('authorization')
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const supabase = createAdminClient()
  await clearOldPhotos(supabase).catch(e => console.error('Could not clear old Ball Boy photos', e)) // this job runs once a day
  const now = new Date().toISOString()
  // Plans ending within 3 days: one alert and one email each, before any that have ended are closed.
  const reminded = await remindPlansEnding(supabase as any, getAppUrl(request)).catch(e => { console.error('Could not send plan reminders', e); return 0 })

  const { data: expired, error: findError } = await supabase
    .from('membership_subscriptions')
    .select('id, user_id, tier')
    .eq('status', 'active')
    .not('ends_at', 'is', null)
    .lt('ends_at', now)

  if (findError) {
    return NextResponse.json({ error: findError.message }, { status: 500 })
  }
  if (!expired || expired.length === 0) {
    return NextResponse.json({ expired: 0, reminded })
  }

  const { error: subError } = await supabase
    .from('membership_subscriptions')
    .update({ status: 'cancelled' })
    .in('id', expired.map(s => s.id))
  if (subError) {
    return NextResponse.json({ error: subError.message }, { status: 500 })
  }

  // A user could have since bought a newer membership (a fresh row with its
  // own later ends_at) -- only drop their tier back to casual if the row
  // that just expired is still their most recent one, otherwise this would
  // wrongly downgrade someone who already renewed.
  const userIds = Array.from(new Set(expired.map(s => s.user_id)))
  let downgraded = 0
  for (const userId of userIds) {
    const { data: latest } = await supabase
      .from('membership_subscriptions')
      .select('status')
      .eq('user_id', userId)
      .order('started_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (latest?.status === 'cancelled') {
      const { data: was } = await supabase.from('profiles').update({ membership_tier: 'casual' }).eq('id', userId).neq('membership_tier', 'casual').select('home_venue_slug').maybeSingle()
      if (!was) continue // already on Casual by their own choice
      downgraded++
      await tellPlanEnded(supabase, userId, (was as any).home_venue_slug ?? null, expired.find(s => s.user_id === userId)!.tier).catch(err => console.error('Could not tell a member their plan ended', err))
    }
  }

  return NextResponse.json({ expired: expired.length, downgraded, reminded })
}
