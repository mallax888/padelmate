// Server-only: the parts of the starter ideas (lib/ideas.ts) that happen by themselves. Run by the 15-minute job
// (app/api/cron/booking-reminders). Each part is safe to run again: idea_nudges remembers who was already told.
//
//   Last-minute deals: when a court is still free about 2 hours before a start time, the club's players hear about
//                      it once a day at most (the discount itself is in the price check, lib/booking-price.ts).
//   Weekly regulars:   players who booked the same day and time twice get one note offering it every week.
//   Bring a friend:    once a friend who signed up with a player's link has played at the club, both get credit.
import { randomBytes } from 'node:crypto'
import { getVenue } from '@/lib/venues'
import { venueClock } from '@/lib/today'
import { dayHours } from '@/lib/venue-hours'
import { isOpenForBooking, loadVenueSettings, weekFor } from '@/lib/venue-settings'
import { overlaps, toMin } from '@/lib/waitlist-rules'
import { homeClubIds } from '@/lib/offers'
import { sendPushToUser } from '@/lib/push'
import { newGiftCode } from '@/lib/gift-cards'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { addDays, clock, DAY_PLURAL, ideaRunning, weeklyCandidates, LAST_MINUTE_HOURS, type ClubIdea } from '@/lib/ideas'
import { loadClubIdeas } from '@/lib/ideas-server'
import { allRows } from '@/lib/paged'

const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const MAX_TOLD = 300

// Records a nudge; false when this person already had it (so they aren't told twice).
async function firstTime(admin: any, userId: string, key: string): Promise<boolean> {
  const { error } = await admin.from('idea_nudges').insert({ user_id: userId, key })
  return !error
}

async function tell(admin: any, userId: string, type: string, title: string, message: string, url: string) {
  await admin.from('notifications').insert({ user_id: userId, type, message: message.slice(0, 500) })
  await sendPushToUser(admin, userId, { title, body: message, url }).catch(() => null)
}

// The start times (on the hour or half hour) between 1h45 and 2h from now that still have a free court.
export async function freeStartsSoon(admin: any, slug: string, nowMs: number): Promise<{ date: string; start: string }[]> {
  const { date, minutes } = venueClock(slug, nowMs)
  const settings = await loadVenueSettings(admin)
  if (!isOpenForBooking(settings, slug)) return []
  const hours = dayHours(weekFor(settings, slug), date)
  if (!hours) return []
  const lead = LAST_MINUTE_HOURS * 60
  const starts: number[] = []
  for (let m = Math.ceil((minutes + lead - 15) / 30) * 30; m <= minutes + lead; m += 30) {
    if (m > minutes + lead - 15 && m >= toMin(hours.open) && m + 60 <= toMin(hours.close)) starts.push(m)
  }
  if (!starts.length) return []
  const { data: courts } = await admin.from('courts').select('id').eq('venue_slug', slug).eq('is_active', true)
  const ids = ((courts ?? []) as any[]).map(c => c.id as string)
  if (!ids.length) return []
  const { data: taken } = await admin.from('bookings').select('court_id, start_time, duration_minutes').in('court_id', ids).eq('date', date).in('status', ['confirmed', 'blocked'])
  const busy = (taken ?? []) as any[]
  return starts.filter(s => ids.some(id => !busy.some(b => b.court_id === id && overlaps(toMin(b.start_time), b.duration_minutes ?? 60, s, 60))))
    .map(s => ({ date, start: hm(s) }))
}

async function lastMinuteAlerts(admin: any, idea: ClubIdea, nowMs: number): Promise<number> {
  const slug = idea.venue_slug
  const free = await freeStartsSoon(admin, slug, nowMs)
  if (!free.length) return 0
  const { date, start } = free[0]
  const ids = (await homeClubIds(admin, slug)).slice(0, MAX_TOLD)
  // Not anyone already playing at the club that day.
  const { data: playing } = await admin.from('bookings').select('user_id, courts!inner(venue_slug)').eq('date', date).eq('status', 'confirmed').eq('courts.venue_slug', slug)
  const busy = new Set(((playing ?? []) as any[]).map(b => b.user_id))
  const club = getVenue(slug).name, pct = idea.settings.percent ?? 30
  let told = 0
  for (const id of ids) {
    if (busy.has(id) || !(await firstTime(admin, id, `last_minute:${slug}:${date}`))) continue
    await tell(admin, id, 'last_minute', `${pct}% off a court today`, `A court is free at ${clock(start)} today at ${club}. Book it in the next 2 hours for ${pct}% off.`, '/book')
    told++
  }
  return told
}

async function weeklyNotes(admin: any, idea: ClubIdea, today: string): Promise<number> {
  const slug = idea.venue_slug
  const { data: courts } = await admin.from('courts').select('id').eq('venue_slug', slug)
  const ids = ((courts ?? []) as any[]).map(c => c.id as string)
  if (!ids.length) return 0
  const { data: rows } = await allRows(admin.from('bookings').select('user_id, date, start_time, status, regular_id').in('court_id', ids)
    .gte('date', addDays(today, -56)).lt('date', today))
  const { data: regs } = await admin.from('regulars').select('user_id, start_time, start_date').eq('venue_slug', slug).eq('status', 'active')
  const has = new Set(((regs ?? []) as any[]).map(r => `${r.user_id}|${new Date(r.start_date + 'T12:00:00Z').getUTCDay()}|${String(r.start_time).slice(0, 5)}`))
  const club = getVenue(slug).name
  let told = 0
  for (const c of weeklyCandidates((rows ?? []) as any[], (u, d, t) => has.has(`${u}|${d}|${t}`)).slice(0, MAX_TOLD)) {
    if (!(await firstTime(admin, c.userId, `weekly:${slug}:${c.dow}:${c.time}`))) continue
    await tell(admin, c.userId, 'weekly_offer', 'Make it your weekly game?',
      `You've played ${DAY_PLURAL[c.dow]} at ${clock(c.time)} at ${club} ${c.times} times. Book it as your weekly game and the court is yours every week.`, '/book')
    told++
  }
  return told
}

// A club gift credit (the same kind a gift card gives), marked as a reward so it never counts as a sale.
async function giveCredit(admin: any, slug: string, userId: string, cents: number, today: string): Promise<boolean> {
  const { data: p } = await admin.from('profiles').select('full_name, nickname, email').eq('id', userId).maybeSingle()
  const now = new Date().toISOString()
  for (let i = 0; i < 3; i++) {
    const { error } = await admin.from('gift_cards').insert({
      code: newGiftCode(n => randomBytes(n)), venue_slug: slug, amount_cents: cents, currency: currencyForVenueSlug(slug),
      buyer_name: getVenue(slug).name, to_name: p?.nickname ?? p?.full_name ?? 'Player', to_email: p?.email ?? 'player@padeltech.app',
      message: 'Bring a friend', status: 'paid', paid_at: now, sent_at: now, redeemed_by: userId, redeemed_at: now,
      expires_on: addDays(today, 365), source: 'reward',
    })
    if (!error) return true
    if (!/duplicate|unique/i.test(String(error.message))) return false
  }
  return false
}

async function friendRewards(admin: any, ideas: ClubIdea[], nowMs: number): Promise<number> {
  const { data: waiting, error } = await admin.from('referrals').select('id, venue_slug, referrer_id, friend_id, created_at').eq('status', 'waiting')
  if (error || !waiting?.length) return 0
  let done = 0
  for (const r of waiting as any[]) {
    const today = venueClock(r.venue_slug, nowMs).date
    // The idea that was running when the friend signed up sets the amount.
    const joined = venueClock(r.venue_slug, Date.parse(r.created_at)).date // the club's own date, not UTC
    const idea = ideas.find(i => i.venue_slug === r.venue_slug && i.kind === 'bring_friend' && i.starts_on <= joined)
    if (!idea) continue
    const { data: played } = await admin.from('bookings').select('id, courts!inner(venue_slug)').eq('user_id', r.friend_id).eq('status', 'confirmed')
      .lt('date', today).eq('courts.venue_slug', r.venue_slug).limit(1)
    if (!played?.length) continue
    // Claim it first, so two runs at once can't pay twice.
    const { data: claimed } = await admin.from('referrals').update({ status: 'rewarded', rewarded_at: new Date(nowMs).toISOString() }).eq('id', r.id).eq('status', 'waiting').select('id')
    if (!claimed?.length) continue
    const cents = (idea.settings.credit ?? 10) * 100
    const amount = formatPrice(cents / 100, currencyForVenueSlug(r.venue_slug)), club = getVenue(r.venue_slug).name
    for (const [who, other] of [[r.referrer_id, 'your friend'], [r.friend_id, 'you']] as const) {
      if (await giveCredit(admin, r.venue_slug, who, cents, today)) {
        await tell(admin, who, 'referral_credit', `${amount} credit at ${club}`, `Thanks for playing! ${amount} credit is on your account to spend at ${club}, because ${other === 'you' ? 'you joined with a friend\'s link' : 'your friend played their first game'}.`, '/wallet')
      }
    }
    done++
  }
  return done
}

export async function runIdeaJobs(admin: any, nowMs = Date.now()): Promise<{ lastMinute: number; weekly: number; friends: number }> {
  const ideas = await loadClubIdeas(admin)
  if (!ideas.length) return { lastMinute: 0, weekly: 0, friends: 0 }
  let lastMinute = 0, weekly = 0
  for (const idea of ideas) {
    const today = venueClock(idea.venue_slug, nowMs).date
    if (!ideaRunning(idea, today)) continue
    if (idea.kind === 'last_minute') lastMinute += await lastMinuteAlerts(admin, idea, nowMs).catch(() => 0)
    if (idea.kind === 'weekly') weekly += await weeklyNotes(admin, idea, today).catch(() => 0)
  }
  const friends = await friendRewards(admin, ideas, nowMs).catch(() => 0)
  return { lastMinute, weekly, friends }
}
