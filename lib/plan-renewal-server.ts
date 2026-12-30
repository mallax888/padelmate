// Server side of renewing a plan: whose plan is about to end or has just ended, their month in numbers, and the one alert
// and email 3 days before. The rules and words are in lib/plan-renewal.ts.
import type { SupabaseClient } from '@supabase/supabase-js'
import { sendClubEmail } from '@/lib/club-server'
import { loadPlanRows } from '@/lib/club-plans'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { startsAtMs } from '@/lib/home-rules'
import { withLink } from '@/lib/notify-links'
import { effectivePlans, planOf, type Plan } from '@/lib/plan-rules'
import { AFTER_DAYS, TELL_BEFORE, endingWords, renewalOf, type Renewal } from '@/lib/plan-renewal'
import { planSavings, type SavingsLine } from '@/lib/plan-savings'
import { sendPushToUser } from '@/lib/push'
import { timezoneForVenueSlug } from '@/lib/timezone'
import { getVenue } from '@/lib/venues'

type Admin = SupabaseClient<any>
const DAY = 86400000

// Their games at their home club over the last 30 days (only ones that have started).
export async function loadPlanMonth(db: Admin, userId: string, home: string | null, current: Plan, plans: Plan[], nowMs: number = Date.now()): Promise<SavingsLine | null> {
  if (!home) return null
  const { data } = await (db as any).from('bookings').select('date, start_time, price_nzd, discount_applied, status, courts!inner(venue_slug)')
    .eq('user_id', userId).eq('courts.venue_slug', home).in('status', ['confirmed', 'completed'])
    .gte('date', new Date(nowMs - 31 * DAY).toISOString().slice(0, 10)).lte('date', new Date(nowMs + DAY).toISOString().slice(0, 10))
  const played = ((data ?? []) as any[]).filter(b => { const at = startsAtMs(b); return at <= nowMs && at >= nowMs - 30 * DAY })
  return planSavings(played.map(b => ({ price: Number(b.price_nzd), discount: Number(b.discount_applied) || 0 })), current, plans)
}

const find = (plans: Plan[], key: string): Plan | null => { const p = planOf(plans, key); return p.key === key ? p : null } // null: the club has removed it

export async function loadRenewal(admin: Admin, o: { userId: string; tier: string | null | undefined; home: string | null }, nowMs: number = Date.now()): Promise<Renewal | null> {
  const db: any = admin, tier = o.tier ?? 'casual', on = tier !== 'casual'
  let state: 'ending' | 'ended' = 'ending', key = tier, endMs: number
  if (on) {
    const { data } = await db.from('membership_subscriptions').select('ends_at').eq('user_id', o.userId).eq('tier', tier).eq('status', 'active').not('ends_at', 'is', null).order('ends_at', { ascending: false }).limit(1)
    if (!data?.[0]) return null
    endMs = Date.parse(data[0].ends_at)
    if (endMs - nowMs > 9 * DAY) return null
  } else {
    // Only when it ran out by itself (the daily job says so in a note), never when they chose Casual.
    const since = new Date(nowMs - AFTER_DAYS * DAY).toISOString()
    const { data: told } = await db.from('notifications').select('created_at').eq('user_id', o.userId).like('type', 'membership_ended%').gte('created_at', since).limit(1)
    if (!told?.length) return null
    const { data } = await db.from('membership_subscriptions').select('tier, ends_at').eq('user_id', o.userId).eq('status', 'cancelled').lte('ends_at', new Date(nowMs).toISOString()).order('ends_at', { ascending: false }).limit(1)
    if (!data?.[0]) return null
    state = 'ended'; key = data[0].tier; endMs = Date.parse(data[0].ends_at)
  }
  const plans = effectivePlans(o.home ? await loadPlanRows(db, [o.home]) : null, o.home), plan = find(plans, key)
  const month = await loadPlanMonth(admin, o.userId, o.home, plan ?? planOf(plans, tier), plans, nowMs)
  return renewalOf({ state, tier: key, plan, endMs, nowMs, tz: timezoneForVenueSlug(o.home), month })
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)

// Once a day: everyone whose plan ends within 3 days is told once, by alert and email. Someone who has renewed has a later
// end date, so they aren't.
export async function remindPlansEnding(admin: Admin, appUrl: string, nowMs: number = Date.now()): Promise<number> {
  const db: any = admin, iso = (ms: number) => new Date(ms).toISOString()
  const { data: rows } = await db.from('membership_subscriptions').select('user_id, tier, created_at').eq('status', 'active').gt('ends_at', iso(nowMs)).lte('ends_at', iso(nowMs + (TELL_BEFORE + 1) * DAY))
  let told = 0
  for (const userId of Array.from(new Set(((rows ?? []) as any[]).filter(r => nowMs - Date.parse(r.created_at) > DAY).map(r => r.user_id as string)))) {
    try {
      const { data: who } = await db.from('profiles').select('membership_tier, home_venue_slug, email, nickname, full_name').eq('id', userId).maybeSingle()
      if (!who || !who.membership_tier || who.membership_tier === 'casual') continue
      const home: string | null = who.home_venue_slug ?? null
      const r = await loadRenewal(admin, { userId, tier: who.membership_tier, home }, nowMs)
      if (!r || r.state !== 'ending' || r.days !== TELL_BEFORE) continue // that one day only: they may clear the note from the bell, so it can't be what stops a second email
      const { data: before } = await db.from('notifications').select('id').eq('user_id', userId).like('type', 'membership_ending%').gte('created_at', iso(nowMs - 10 * DAY)).limit(1)
      if (before?.length) continue
      const club = home ? getVenue(home).name : null, say = endingWords(r, club)
      const { error } = await db.from('notifications').insert({ user_id: userId, type: withLink('membership_ending', '/membership'), message: `${say.title}. ${say.body}` })
      if (error) { console.error('Could not note that a plan is ending', error); continue } // no note, no alert: it would go out again tomorrow
      told++
      await sendPushToUser(admin as any, userId, { title: say.title, body: say.body, url: '/membership' }).catch(() => null)
      if (!who.email) continue
      const cur = currencyForVenueSlug(home), first = String(who.nickname ?? who.full_name ?? '').split(' ')[0]
      await sendClubEmail({
        to: who.email, subject: say.title, heading: say.title, preheader: say.body,
        intro: `${first ? `Hi ${esc(first)}, you` : 'You'} have ${TELL_BEFORE} days left${club ? ` at ${esc(club)}` : ''}. ${r.price === null ? 'Your club no longer sells this plan, but you can pick another any time.' : 'Renew any time before it ends and you keep the time you have left.'}`,
        rows: [...(r.saved !== null ? [{ label: 'Saved in the last 30 days', value: formatPrice(r.saved, cur) }] : []), ...(r.price !== null ? [{ label: 'Another month', value: formatPrice(r.price, cur) }] : [])],
        ctaText: r.price === null ? 'See the plans' : 'Renew my plan', ctaUrl: `${appUrl}/membership`,
        note: 'Happy to let it go? Do nothing. It ends by itself and you won’t be charged.', footer: `You’re getting this because you have a plan${club ? ` at ${club}` : ''}.`,
      })
    } catch (e) { console.error('Could not tell a member their plan is ending', userId, e) }
  }
  return told
}
