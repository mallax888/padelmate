// Server-only: tell players who asked ("Tell me when a game opens", database 061) about new open games at their home
// club around their level. Each game is announced once (open_matches.alerted_at); each player gets at most one alert
// a day. Run every 15 minutes with the booking reminders.
import { sendPushToUser } from '@/lib/push'
import { venueInstant, timezoneForVenueSlug } from '@/lib/timezone'
import { getVenue } from '@/lib/venues'
import { fmtClock } from '@/lib/clock'
import { formatDate } from '@/lib/utils'

const LEVEL_SLACK = 0.5 // a little either side of the game's level range

export async function alertNewOpenGames(admin: any, nowMs = Date.now()): Promise<number> {
  const today = new Date(nowMs).toISOString().slice(0, 10)
  const { data: games, error } = await admin.from('open_matches')
    .select('id, venue_slug, organizer_id, date, start_time, skill_min, skill_max, spots_total')
    .is('alerted_at', null).eq('status', 'open').eq('visibility', 'public').gte('date', today).limit(50)
  if (error || !games?.length) return 0
  let sent = 0
  const since = new Date(nowMs - 24 * 3600 * 1000).toISOString()
  for (const g of games as any[]) {
    // Claim the game first, so two runs never announce it twice.
    const { data: claimed } = await admin.from('open_matches').update({ alerted_at: new Date(nowMs).toISOString() }).eq('id', g.id).is('alerted_at', null).select('id').maybeSingle()
    if (!claimed) continue
    // A game that has already started (the date filter above is UTC's, a day behind each New Zealand morning) is
    // marked as seen and not announced.
    if (venueInstant(g.date, String(g.start_time).length === 5 ? `${g.start_time}:00` : g.start_time, timezoneForVenueSlug(g.venue_slug)).getTime() <= nowMs) continue
    const { data: people } = await admin.from('profiles').select('id, skill_rating').eq('open_play_alerts', true).eq('home_venue_slug', g.venue_slug).neq('id', g.organizer_id ?? '').limit(500)
    const min = Number(g.skill_min ?? 0) - LEVEL_SLACK, max = Number(g.skill_max ?? 7) + LEVEL_SLACK
    const fits = ((people ?? []) as any[]).filter(p => p.skill_rating == null || (Number(p.skill_rating) >= min && Number(p.skill_rating) <= max))
    if (!fits.length) continue
    // At most one alert a day each.
    const { data: recent } = await admin.from('notifications').select('user_id').eq('type', 'open_play_alert').gte('created_at', since).in('user_id', fits.map(p => p.id))
    const already = new Set(((recent ?? []) as any[]).map(r => r.user_id))
    const club = getVenue(g.venue_slug).name
    const when = `${formatDate(g.date)} at ${fmtClock(g.start_time)}`
    for (const p of fits.filter(p => !already.has(p.id))) {
      await admin.from('notifications').insert({ user_id: p.id, type: 'open_play_alert', message: `A game at your level just opened at ${club}: ${when}. Tap to join.` }).then(() => {}, () => {})
      await sendPushToUser(admin, p.id, { title: 'A game at your level just opened', body: `${club} · ${when}`, url: '/find-a-game' }).catch(() => {})
      sent++
    }
  }
  return sent
}
