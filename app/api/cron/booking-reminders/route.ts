import { endStaleTournaments } from '@/lib/tournament-server'
import { NextResponse } from 'next/server'
import { cronGate } from '@/lib/cron-gate'
import { createAdminClient } from '@/lib/supabase-admin'
import { venueInstant, timezoneForVenueSlug } from '@/lib/timezone'
import { getAppUrl } from '@/lib/env'
import { reminderDue } from '@/lib/game-reminder'
import { remindGame } from '@/lib/game-reminder-server'
import { alertNewOpenGames } from '@/lib/open-play-alerts-server'
import { sendDueGiftCards } from '@/lib/gift-cards-server'
import { runIdeaJobs } from '@/lib/ideas-jobs'
import { leagueJobs } from '@/lib/leagues-server'
import { findGameJobs } from '@/lib/find-game-server'
import { syncClubs } from '@/lib/clubs-sync'
import { rainJobs } from '@/lib/rain-server'
import { signupJobs } from '@/lib/tournament-signup-server'
import { allRows } from '@/lib/paged'

// The UTC calendar date `days` away from this instant, as 'YYYY-MM-DD'.
const isoDateOffset = (from: Date, days: number) =>
  new Date(from.getTime() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

export const maxDuration = 60

export async function GET(request: Request) {
  const stop = await cronGate(request, 'booking-reminders')
  if (stop) return stop
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)

  const admin = createAdminClient()
  const nowMs = Date.now()
  const now = new Date(nowMs)

  const { data: bookings, error } = await allRows(admin
    .from('bookings')
    .select('id, user_id, date, start_time, end_time, created_at, payment_method, stripe_payment_id, courts(name, type, venue_slug)')
    .eq('status', 'confirmed')
    .is('reminder_sent_at', null)
    .not('user_id', 'is', null)
    // A day either side of today in UTC, because bookings.date is the court's calendar date, which is already tomorrow
    // in Auckland while it is still today in UTC. The precise check (lib/game-reminder.ts) is what decides.
    .gte('date', isoDateOffset(now, -1))
    .lte('date', isoDateOffset(now, 2)))

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  let remindersSent = 0
  for (const b of (bookings ?? []) as any[]) {
    // The court's wall clock, not the server's.
    const startMs = venueInstant(b.date, b.start_time, timezoneForVenueSlug(b.courts?.venue_slug)).getTime()
    const due = reminderDue({ startMs, createdMs: b.created_at ? Date.parse(b.created_at) : null, nowMs })
    if (!due) continue
    try { if (await remindGame(admin, b, due === 'late', getAppUrl(request))) remindersSent++ } catch (err) { console.error('Game reminder failed', b.id, err) }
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
  return NextResponse.json({ remindersSent, openPlayAlerts, giftCardsSent, ideas, leagues, findGame, rainAlerts, signups, tournamentsEnded })
}
