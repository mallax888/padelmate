import { endStaleTournaments } from '@/lib/tournament-server'
import { fmtClock } from '@/lib/clock'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { sendPushToUser } from '@/lib/push'
import { venueInstant, timezoneForVenueSlug } from '@/lib/timezone'
import { fmtClockRange } from '@/lib/clock'
import { resend, emailFrom } from '@/lib/resend'
import { renderEmailShell } from '@/lib/email-template'
import { getVenue } from '@/lib/venues'
import { getAppUrl } from '@/lib/env'
import { alertNewOpenGames } from '@/lib/open-play-alerts-server'
import { sendDueGiftCards } from '@/lib/gift-cards-server'
import { runIdeaJobs } from '@/lib/ideas-jobs'
import { leagueJobs } from '@/lib/leagues-server'
import { findGameJobs } from '@/lib/find-game-server'
import { syncClubs } from '@/lib/clubs-sync'
import { rainJobs } from '@/lib/rain-server'
import { signupJobs } from '@/lib/tournament-signup-server'
import { allRows } from '@/lib/paged'

// The "your game is in 2 hours" email: the game at a glance, who's playing, whether everyone has paid, and directions.
// Best effort: a failed email never stops the reminder being marked sent.
async function emailReminder(admin: any, b: any, appUrl: string): Promise<void> {
  if (!process.env.RESEND_API_KEY) return
  try {
    const { data: who } = await admin.from('profiles').select('email, full_name, nickname').eq('id', b.user_id).maybeSingle()
    if (!who?.email) return
    const { data: splits } = await admin.from('booking_splits').select('status, profiles!booking_splits_user_id_fkey ( full_name, nickname )').eq('booking_id', b.id)
    const name = (p: any) => (p?.nickname ?? p?.full_name ?? '').trim()
    const others = ((splits ?? []) as any[]).map(s => name(s.profiles)).filter(Boolean)
    const unpaid = ((splits ?? []) as any[]).filter(s => s.status === 'pending').length
    const venue = b.courts?.venue_slug ? getVenue(b.courts.venue_slug) : null
    const me = name(who) || 'there'
    await resend.emails.send({
      from: emailFrom(), to: who.email, subject: `In 2 hours: padel at ${fmtClock(b.start_time)} 🎾`,
      html: renderEmailShell({
        preheader: `${b.courts?.name ?? 'Your court'}${venue ? ` at ${venue.name}` : ''} · ${fmtClock(b.start_time)}`,
        heading: `Game on, ${me.split(' ')[0]}!`,
        intro: 'Your game starts in about 2 hours. Here it is at a glance.',
        ticket: {
          kicker: 'In 2 hours',
          title: `${fmtClockRange(b.start_time, b.end_time)}, ${b.courts?.name ?? 'Your court'}`,
          sub: venue ? `${venue.name}, ${venue.address}` : undefined,
          people: [me, ...others],
          ...(splits && splits.length ? { rowLabel: unpaid ? 'Still to pay' : "Everyone's paid", rowValue: unpaid ? `${unpaid} ${unpaid === 1 ? 'player' : 'players'}` : `${splits.length + 1} of ${splits.length + 1} ✓`, rowAccent: !unpaid } : {}),
        },
        ctaText: 'See your booking', ctaUrl: `${appUrl}/mybookings?open=${b.id}`,
        ...(venue ? { secondText: 'Get directions', secondUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${venue.name}, ${venue.address}`)}` } : {}),
        footer: '',
      }),
    })
  } catch (err) { console.error('Reminder email failed', b.id, err) }
}

// The UTC calendar date `days` away from this instant, as 'YYYY-MM-DD'.
const isoDateOffset = (from: Date, days: number) =>
  new Date(from.getTime() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

// A booking is "due" once its start time falls inside this window from now.
// The window is wider than the trigger interval (run every 15 min via
// .github/workflows/booking-reminders.yml -- Vercel Hobby only allows daily
// cron, so GitHub Actions' scheduler is used instead) so a slightly-delayed
// run can't skip a booking entirely -- reminder_sent_at still guarantees
// each booking only gets pushed once.
const WINDOW_START_MIN = 105
const WINDOW_END_MIN = 135

export async function GET(request: Request) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  if (!process.env.CRON_SECRET) {
    console.error('CRON_SECRET is not set on this deployment — booking reminders cannot run')
    return NextResponse.json({ error: 'Server misconfigured: CRON_SECRET is not set' }, { status: 500 })
  }
  const auth = request.headers.get('authorization')
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const admin = createAdminClient()
  const now = new Date()
  const windowStart = new Date(now.getTime() + WINDOW_START_MIN * 60 * 1000)
  const windowEnd = new Date(now.getTime() + WINDOW_END_MIN * 60 * 1000)

  const { data: bookings, error } = await allRows(admin
    .from('bookings')
    .select('id, user_id, date, start_time, end_time, courts(name, type, venue_slug)')
    .eq('status', 'confirmed')
    .is('reminder_sent_at', null)
    .not('user_id', 'is', null)
    // A day either side of the UTC window, because bookings.date is the
    // court's calendar date, which is already tomorrow in Auckland while it
    // is still today in UTC. Narrowing to the UTC date dropped exactly the
    // bookings this cron exists to remind about; the precise check below is
    // what actually decides, so casting wider here costs only a few rows.
    .gte('date', isoDateOffset(windowStart, -1))
    .lte('date', isoDateOffset(windowEnd, 1)))

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const due = (bookings ?? []).filter(b => {
    // The court's wall clock, not the server's. Parsed as UTC, a 7pm
    // Auckland booking looked like 7pm UTC -- so the "in 2 hours" push went
    // out about ten hours after the game had finished.
    const startsAt = venueInstant(
      b.date,
      b.start_time,
      timezoneForVenueSlug((b.courts as any)?.venue_slug),
    )
    return startsAt >= windowStart && startsAt <= windowEnd
  })

  for (const b of due) {
    const court = b.courts as any
    await sendPushToUser(admin, b.user_id!, {
      title: 'Court time in 2 hours',
      body: `${court?.name ?? 'Your court'}${court?.type ? ' — ' + court.type : ''} at ${fmtClock(b.start_time)}`,
      url: `/mybookings?open=${b.id}`,
    })
    await emailReminder(admin, b, getAppUrl(request))
    await admin.from('bookings').update({ reminder_sent_at: new Date().toISOString() }).eq('id', b.id)
  }

  // New open games, to the players who asked to hear about them (database 061; quietly nothing before it's run).
  const openPlayAlerts = await alertNewOpenGames(admin).catch(() => 0)
  // Gift cards whose day has come (Christmas morning, say) go out from 7 am at their club. This job runs every 15
  // minutes, so they arrive just after 7 all year; the once-a-day job (send-gift-cards) stays as a backstop.
  const giftCardsSent = await sendDueGiftCards(admin, getAppUrl(request)).catch(() => 0)
  // The starter ideas an owner switched on (Ideas): last-minute alerts, weekly-game notes, bring-a-friend credit.
  const ideas = await runIdeaJobs(admin).catch(() => null)
  // Leagues: unplayed matches become draws the Monday after; finished leagues close.
  const leagues = await leagueJobs(admin).catch(() => null)
  // Find me a game: games whose shares are all paid go ahead, holds that ran out are let go. (Looking for new ones is switched off.)
  const findGame = await findGameJobs(admin).catch(() => null)
  // Rain alerts for outdoor games (database 073; quietly nothing before it's run).
  const rainAlerts = await rainJobs(admin).catch(() => null)
  // Tournament sign-ups: held spots that ran out go to the next person; reminders the day before (database 075).
  const signups = await signupJobs(admin).catch(() => null)
  // Tournaments still live a week after their day end by themselves (lib/tournament-end.ts).
  const tournamentsEnded = await endStaleTournaments(admin as any).catch(() => null)
  return NextResponse.json({ remindersSent: due.length, openPlayAlerts, giftCardsSent, ideas, leagues, findGame, rainAlerts, signups, tournamentsEnded })
}
