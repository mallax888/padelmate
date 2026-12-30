import { NextResponse } from 'next/server'
import { walkInName } from '@/lib/walk-in'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { bookerShareCents } from '@/lib/share-rules'
import { hoursUntilBooking } from '@/lib/timezone'

export async function GET(request: Request) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', session.user.id).single()
  if (!profile || !['staff', 'admin'].includes((profile as any).role)) {
    return NextResponse.json({ error: 'Not authorized' }, { status: 403 })
  }

  const bookingId = new URL(request.url).searchParams.get('bookingId')
  if (!bookingId) {
    return NextResponse.json({ error: 'Missing bookingId' }, { status: 400 })
  }

  // Caller's own session client (not the service-role admin client) so
  // "Staff can manage all bookings" RLS scopes this to the caller's own
  // venue/country -- same pattern as cancel-booking/reschedule-booking.
  const { data: booking } = await supabase
    .from('bookings')
    .select('id, price_nzd, status, user_id, notes, courts(venue_slug), profiles!bookings_user_id_fkey(full_name, nickname)')
    .eq('id', bookingId)
    .maybeSingle()
  // Being able to read the booking isn't enough: someone on a club's team can also read a game they play in at another
  // club. It has to be at a club they cover.
  const caller = await loadTeamCaller()
  const slug = (booking as any)?.courts?.venue_slug
  if (!booking || !caller || !slug || !covers(caller.reach, { kind: 'club', venueSlug: slug })) {
    return NextResponse.json({ error: 'Booking not found or outside your venue' }, { status: 404 })
  }
  // Prices, amounts and totals go to investors, and to managers who see the money (a switch in Team).
  const seesMoney = caller.role === 'admin' || caller.seesMoney
  // The database shows a cost share only to the people in it, so the club's view of who is sharing is read with the
  // server's own access, now that the booking is known to be theirs.
  const admin = createAdminClient() as any

  const { data: openMatch } = await supabase
    .from('open_matches')
    .select('id, organizer_id')
    .eq('booking_id', bookingId)
    .maybeSingle()

  const organizerName = (booking as any).profiles?.nickname ?? (booking as any).profiles?.full_name ?? walkInName((booking as any).notes)?.name ?? '—'

  // No-show: only offered once the booking has started, and only when the 037 database change has been
  // run (until then this query errors and the roster simply has no no-show control).
  const { data: ns, error: nsError } = await supabase.from('bookings').select('no_show_at, date, start_time, courts(venue_slug)').eq('id', bookingId).maybeSingle()
  const noShow = {
    available: !nsError && (booking as any).status === 'confirmed',
    at: (ns as any)?.no_show_at ?? null,
    started: !!ns && hoursUntilBooking((ns as any).date, (ns as any).start_time, (ns as any).courts?.venue_slug) <= 0,
  }

  // Who previously held each seat, keyed by row id. The replaced_* columns
  // arrive with 019_seat_replacement_history.sql; until that's been run this
  // query simply errors and every seat reports no predecessor, rather than
  // taking the whole roster down with it.
  const loadReplacedNames = async (table: 'booking_splits' | 'open_match_players', rowIds: string[]) => {
    const empty = new Map<string, string>()
    if (rowIds.length === 0) return empty
    const column = table === 'booking_splits' ? 'replaced_user_id' : 'replaced_player_id'
    const { data, error } = await admin.from(table).select(`id, ${column}`).in('id', rowIds)
    if (error || !data) return empty
    const byProfileId = new Map<string, string[]>()
    for (const row of data as any[]) {
      const profileId = row[column]
      if (!profileId) continue
      byProfileId.set(profileId, [...(byProfileId.get(profileId) ?? []), row.id])
    }
    if (byProfileId.size === 0) return empty
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, full_name, nickname')
      .in('id', Array.from(byProfileId.keys()))
    for (const p of profiles ?? []) {
      const name = (p as any).nickname ?? p.full_name ?? '—'
      for (const rowId of byProfileId.get(p.id) ?? []) empty.set(rowId, name)
    }
    return empty
  }

  if (openMatch) {
    const { data: matchPlayers } = await supabase
      .from('open_match_players')
      .select('id, player_id, status, profiles!open_match_players_player_id_fkey(full_name, nickname)')
      .eq('match_id', openMatch.id)

    const replacedNames = await loadReplacedNames('open_match_players', (matchPlayers ?? []).map((p: any) => p.id))

    const seated = new Set([booking.user_id, ...(matchPlayers ?? []).filter((p: any) => p.status !== 'declined').map((p: any) => p.player_id)])
    const { data: shares } = await admin.from('booking_splits').select('id, user_id, status, profiles!booking_splits_user_id_fkey(full_name, nickname)').eq('booking_id', bookingId)
    const sharers = (shares ?? []).filter((x: any) => x.user_id && x.status !== 'cancelled' && !seated.has(x.user_id)).map((x: any) => ({
      id: x.user_id as string, playerId: x.user_id as string, rowId: null as string | null, name: x.profiles?.nickname ?? x.profiles?.full_name ?? '—', role: 'sharing', joinStatus: 'accepted' as string | null, paymentStatus: x.status as string, replacedName: null as string | null,
    }))

    // Open Play has no per-player payment tracking today -- joining a match
    // doesn't create a booking_splits row or any other payment record, so
    // there's no real "paid" status to show here, only join status.
    const players = [
      { id: booking.user_id, playerId: booking.user_id, rowId: null as string | null, name: organizerName, role: 'organizer', joinStatus: null as string | null, replacedName: null as string | null },
      // The app also seats the organizer in their own game, so they are left out here: they are the row above.
      ...(matchPlayers ?? [])
        .filter((p: any) => p.status !== 'declined' && p.player_id !== booking.user_id)
        .map((p: any) => ({
          id: p.player_id,
          playerId: p.player_id,
          rowId: p.id,
          name: p.profiles?.nickname ?? p.profiles?.full_name ?? '—',
          role: 'joined',
          joinStatus: p.status as string,
          replacedName: replacedNames.get(p.id) ?? null,
        })),
      // Friends sharing the cost who joined without a seat on Open play (an invite link, say). No swap button: their
      // seat is a share, which is swapped on a private booking only.
      ...sharers,
    ]

    return NextResponse.json(moneyFor(seesMoney, { type: 'open_play', players, priceNzd: booking.price_nzd, noShow }))
  }

  const { data: splits } = await admin
    .from('booking_splits')
    .select('id, user_id, amount_nzd, status, profiles!booking_splits_user_id_fkey(full_name, nickname)')
    .eq('booking_id', bookingId)

  const replacedNames = await loadReplacedNames('booking_splits', (splits ?? []).map((s: any) => s.id))

  const totalShares = (splits?.length ?? 0) + 1
  const organizerShare = bookerShareCents(booking.price_nzd, totalShares) / 100
  // A booking sits in 'pending' until its own checkout succeeds -- only then
  // is the organizer's share actually paid, same as everyone else's split.
  const organizerPaid = booking.status !== 'pending'
  const paidTotal = (organizerPaid ? organizerShare : 0)
    + (splits ?? []).filter((s: any) => s.status === 'paid').reduce((sum: number, s: any) => sum + Number(s.amount_nzd), 0)

  const players = [
    { id: booking.user_id, playerId: booking.user_id, rowId: null as string | null, name: organizerName, role: 'organizer', paymentStatus: organizerPaid ? 'paid' : 'pending', amount: organizerShare, replacedName: null as string | null },
    ...(splits ?? []).map((s: any) => ({
      id: s.id,
      playerId: s.user_id,
      rowId: s.id,
      // A seat with no member yet is an invite link that hasn't been opened
      // and accepted -- worth saying so, rather than showing a bare dash that
      // reads like missing data.
      name: s.profiles?.nickname ?? s.profiles?.full_name ?? (s.user_id ? '—' : 'Invite link, not joined yet'),
      role: 'invited',
      paymentStatus: s.status as string,
      amount: Number(s.amount_nzd),
      replacedName: replacedNames.get(s.id) ?? null,
    })),
  ]

  return NextResponse.json(moneyFor(seesMoney, { type: 'split', players, priceNzd: booking.price_nzd, paidTotal, noShow }))
}

// Takes the money out of a roster for anyone who is not an owner: the court price, the total collected and each
// player's share. Who is in the game and whether they have paid stay.
function moneyFor<T extends { players?: any[]; priceNzd?: number; paidTotal?: number }>(seesMoney: boolean, body: T): T {
  if (seesMoney) return body
  const { priceNzd: _p, paidTotal: _t, ...rest } = body as any
  return { ...rest, players: (body.players ?? []).map(({ amount: _a, ...p }: any) => p) } as T
}
