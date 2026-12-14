// Server-only: check-in on Today (065). Who has arrived, who is still to come, who owes, and games that started in
// the last hour with nobody checked in. null when the 065 change hasn't been run, so Today simply shows no check-in.
import type { TodayBooking, NextUp } from '@/lib/today'

const minutesOf = (t: string) => parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3, 5), 10)

export async function loadCheckIn(admin: any, todays: TodayBooking[], courtName: Map<string, string>, nowMinutes: number, nextUp: NextUp[]) {
  const live = todays.filter(b => b.status === 'confirmed' || b.status === 'pending')
  const ids = live.map(b => b.id)
  const { data, error } = ids.length ? await admin.from('bookings').select('id, checked_in_at, no_show_at').in('id', ids) : { data: [], error: null }
  if (error) return null
  const row = new Map(((data ?? []) as any[]).map(r => [r.id as string, r]))
  const at: Record<string, string | null> = {}
  for (const b of live) at[b.id] = row.get(b.id)?.checked_in_at ?? null
  const late = live
    .filter(b => b.status === 'confirmed' && !at[b.id] && !row.get(b.id)?.no_show_at)
    .map(b => ({ b, ago: nowMinutes - minutesOf(b.start_time) }))
    .filter(x => x.ago >= 10 && x.ago <= 60)
    .sort((a, b) => a.ago - b.ago).slice(0, 3)
    .map(({ b, ago }) => ({ id: b.id, start: b.start_time.slice(0, 5), courtName: courtName.get(b.court_id) ?? 'Court', bookerName: b.bookerName, minutesAgo: ago }))
  return {
    arrived: live.filter(b => at[b.id]).length,
    toCome: live.filter(b => !at[b.id] && minutesOf(b.start_time) > nowMinutes).length,
    owes: nextUp.filter(n => n.unpaid > 0).length,
    late,
    at,
  }
}
