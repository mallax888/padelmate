import { fmtClock } from '@/lib/clock'
import { keepClubAccountsOut } from '@/lib/club-guard'
import { createServerClient } from '@/lib/supabase-server'
import RecordMatchForm from '@/components/matches/RecordMatchForm'
import { createAdminClient } from '@/lib/supabase-admin'
import { playerGameList } from '@/lib/games-played-server'
import { isDeleted } from '@/lib/deleted'
import { formatDate } from '@/lib/utils'
import { allRows } from '@/lib/paged'

export const metadata = { title: 'Record a match' }

export default async function RecordMatchPage({
  searchParams,
}: {
  searchParams: { bookingId?: string }
}) {
  const supabase = createServerClient()
  await keepClubAccountsOut(supabase, '/record-match')
  const { data: { session } } = await supabase.auth.getSession()
  const userId = session!.user.id

  const { data: players } = await allRows(supabase
    .from('profiles')
    .select('id, full_name, nickname, avatar_url')
    .not('role', 'eq', 'staff')
    .order('full_name', { ascending: true }))

  // Arriving from "Record the result" on a past booking. Who played is already
  // known -- the organiser plus whoever took a seat -- so there is no reason to
  // make someone pick those same four names out of the member list again.
  // Without a bookingId this is the blank form exactly as before.
  let prefill: { label: string; playerIds: string[] } | null = null

  if (searchParams.bookingId) {
    const { data: booking } = await supabase
      .from('bookings')
      .select('id, date, start_time, user_id, courts(name)')
      .eq('id', searchParams.bookingId)
      .maybeSingle()

    // Only for the person who booked it: someone else's booking is none of
    // their business, and the roster read below would say who played.
    if (booking && booking.user_id === userId) {
      const [{ data: splits }, { data: seats }] = await Promise.all([
        supabase
          .from('booking_splits')
          .select('user_id, status')
          .eq('booking_id', booking.id),
        supabase
          .from('open_match_players')
          .select('player_id, status, open_matches!inner(booking_id)')
          .eq('open_matches.booking_id', booking.id),
      ])

      // Organiser first so they land in Team 1, then everyone who actually
      // held a seat. A withdrawn or declined seat means that person didn't
      // play, so they are left out rather than pre-filled wrongly.
      const ids: string[] = [booking.user_id]
      for (const s of (splits ?? []) as any[]) {
        if (s.user_id && s.status !== 'cancelled' && !ids.includes(s.user_id)) ids.push(s.user_id)
      }
      for (const s of (seats ?? []) as any[]) {
        if (s.player_id && s.status === 'accepted' && !ids.includes(s.player_id)) ids.push(s.player_id)
      }

      prefill = {
        label: `${(booking.courts as any)?.name ?? 'Court'} · ${formatDate(booking.date)} · ${fmtClock(booking.start_time)}`,
        playerIds: ids.slice(0, 4),
      }
    }
  }

  // The people they've shared a court with, most games first, so the usual four are a tap away.
  const together = new Map<string, number>()
  for (const g of await playerGameList(createAdminClient() as any, userId).catch(() => [])) for (const id of g.others) together.set(id, (together.get(id) ?? 0) + 1)
  const lately = Array.from(together.entries()).sort((a, b) => b[1] - a[1]).map(([id]) => id)

  return <RecordMatchForm players={((players ?? []) as any[]).filter(p => !isDeleted(p))} currentUserId={userId} prefill={prefill} lately={lately} />
}
