import { VENUES } from '@/lib/venues'
import { formatDate } from '@/lib/utils'
import { fmtClock } from '@/lib/clock'

// What a shared game link (/g/<booking id>) shows before anyone logs in: the court, the club, the day and time.
// No names and no prices. The id is a long random one, so only people sent the link can find it.
export type GameLink = { court: string; club: string; date: string; time: string; until: string }

export async function loadGameLink(admin: any, id: string): Promise<GameLink | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const { data: b } = await admin.from('bookings').select('id, date, start_time, end_time, status, courts(name, venue_slug)').eq('id', id).maybeSingle()
  if (!b || b.status === 'cancelled') return null
  const venue = VENUES.find(v => v.slug === b.courts?.venue_slug)
  return { court: b.courts?.name ?? 'Court', club: venue?.name ?? 'PadelTech', date: formatDate(b.date), time: fmtClock(b.start_time), until: fmtClock(b.end_time) }
}
