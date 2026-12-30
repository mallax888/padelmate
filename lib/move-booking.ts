// What a moved booking needs, whoever moved it (the player, or the club from the Board): it must fit inside the club's
// opening hours, the Play page must follow it, and everyone in the game must be told.
import { dayHours, toMinutes } from '@/lib/venue-hours'
import { loadVenueSettings } from '@/lib/venue-settings'
import { fmtClock, fmtClockRange } from '@/lib/clock'
import { formatDate } from '@/lib/utils'
import { withLink } from '@/lib/notify-links'
import { sendPushToUser } from '@/lib/push'
import { postUpdate } from '@/lib/chat-server'
import { walkInName } from '@/lib/walk-in'
import type { Spot } from '@/lib/spot'

// Why a booking can't go there, in words for the person moving it; null when it can.
export async function outsideHours(admin: any, slug: string, date: string, start: string, minutes: number): Promise<string | null> {
  const h = dayHours((await loadVenueSettings(admin))[slug]?.hours, date)
  if (!h) return `The club is closed on ${formatDate(date)}.`
  const from = toMinutes(start)
  if (!Number.isFinite(from) || from < toMinutes(h.open) || from + minutes > toMinutes(h.close)) return `The club is open ${fmtClockRange(h.open, h.close)} that day, so it doesn't fit there.`
  return null
}

// The Open play listing, and the league page for a league match, follow the booking.
export async function syncOpenPlay(admin: any, bookingId: string): Promise<void> {
  const { data: b } = await admin.from('bookings').select('court_id, date, start_time, end_time').eq('id', bookingId).maybeSingle()
  if (!b) return
  await admin.from('open_matches').update({ date: b.date, start_time: b.start_time, end_time: b.end_time, court_id: b.court_id }).eq('booking_id', bookingId)
  await admin.from('league_matches').update({ date: b.date, start_time: b.start_time, court_id: b.court_id }).eq('booking_id', bookingId) // no such table before 069: nothing to do
}

// After the booking itself has moved. Best effort: the move stands even if telling someone fails.
export async function afterMove(admin: any, bookingId: string, was: Spot, moverId: string, byClub: boolean, quietInChat = false): Promise<number> {
  try {
    const { data: b } = await admin.from('bookings').select('id, user_id, court_id, date, start_time, end_time, status, notes, courts(name)').eq('id', bookingId).maybeSingle()
    if (!b || b.status === 'blocked') return 0
    await syncOpenPlay(admin, bookingId)
    const { data: match } = await admin.from('open_matches').select('id').eq('booking_id', bookingId).maybeSingle()
    if (b.date === was.date && b.start_time.slice(0, 5) === was.start.slice(0, 5) && b.court_id === was.courtId) return 0
    const [{ data: shares }, { data: seats }, { data: oldCourt }] = await Promise.all([
      admin.from('booking_splits').select('user_id').eq('booking_id', bookingId).in('status', ['pending', 'paid']),
      match ? admin.from('open_match_players').select('player_id').eq('match_id', match.id).eq('status', 'accepted') : Promise.resolve({ data: [] }),
      admin.from('courts').select('name').eq('id', was.courtId).maybeSingle(),
    ])
    const court = b.courts?.name ?? 'Court', sameDay = b.date === was.date
    const to = `${court}, ${formatDate(b.date)} at ${fmtClock(b.start_time)}`, from = `${oldCourt?.name && oldCourt.name !== court ? `${oldCourt.name}, ` : ''}${sameDay ? '' : `${formatDate(was.date)} at `}${fmtClock(was.start)}`
    const message = `${byClub ? 'The club moved your game' : 'Your game moved'}: ${to} (was ${from}).`
    // A walk-in is held in the name of whoever took it at the desk, so there is nobody to tell.
    const people = Array.from(new Set<string>([walkInName(b.notes) ? null : b.user_id, ...(shares ?? []).map((s: any) => s.user_id), ...(seats ?? []).map((s: any) => s.player_id)].filter((x): x is string => !!x && x !== moverId)))
    if (people.length > 0) {
      const url = `/mybookings?open=${bookingId}`
      await admin.from('notifications').insert(people.map(id => ({ user_id: id, type: withLink('booking_rescheduled', url), message })))
      await Promise.all(people.map(id => sendPushToUser(admin, id, { title: 'Your game moved', body: message, url }).catch(() => {})))
    }
    if (!quietInChat) await postUpdate(admin, bookingId, `Moved to ${to}`)
    return people.length
  } catch (e) { console.error('A booking moved, but telling the players failed', e); return 0 }
}
