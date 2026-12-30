import { allRows } from '@/lib/paged'
import { venueClock } from '@/lib/today'
import { gameHasEnded } from '@/lib/game-over'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { VENUES } from '@/lib/venues'
import { dayHours, toMinutes, validateWeek, type WeekHours } from '@/lib/venue-hours'
import { isMissingTable } from '@/lib/venue-settings'
import { clubStates, setClubState } from '@/lib/live-clubs'
import { tellClubWaitlist } from '@/lib/club-waitlist'

// Save a club's opening hours and/or switch it on for booking. Owners, and managers for the opening hours only
// (opening the club and the gift card switch are the owner's); only for clubs inside their own reach. Written with the service role after the
// caller has been checked: the table has no write policy on purpose.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (caller.role !== 'admin' && caller.role !== 'staff') return NextResponse.json({ error: 'Only an investor can change club settings.' }, { status: 403 })

  const body = await request.json().catch(() => ({}))
  if (caller.role === 'staff' && (body?.isOpen !== undefined || body?.giftCards !== undefined)) return NextResponse.json({ error: 'Only an investor can change that.' }, { status: 403 })
  const slug = body?.venueSlug
  if (typeof slug !== 'string' || !VENUES.some(v => v.slug === slug)) return NextResponse.json({ error: 'Unknown club.' }, { status: 400 })
  if (!covers(caller.reach, { kind: 'club', venueSlug: slug })) return NextResponse.json({ error: 'That club is outside your reach.' }, { status: 403 })

  const wantsHours = body.hours !== undefined
  const wantsOpen = body.isOpen !== undefined
  const wantsGifts = body.giftCards !== undefined
  if (wantsGifts && typeof body.giftCards !== 'boolean') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  if (!wantsHours && !wantsOpen && !wantsGifts) return NextResponse.json({ error: 'Nothing to save.' }, { status: 400 })
  let hours: unknown = undefined
  if (wantsHours) {
    const v = validateWeek(body.hours)
    if ('error' in v) return NextResponse.json({ error: v.error }, { status: 400 })
    hours = v.hours
  }
  if (wantsOpen && typeof body.isOpen !== 'boolean') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  // types/database.ts lags the migrations, so this table isn't in it yet.
  const admin: any = createAdminClient()
  const { count: courtCount } = await admin.from('courts').select('id', { count: 'exact', head: true }).eq('venue_slug', slug).eq('is_active', true)
  // A club can't be opened to players with nothing to book.
  if (body.isOpen === true && (courtCount ?? 0) === 0) {
    return NextResponse.json({ error: 'Add at least one court before opening for booking.' }, { status: 400 })
  }

  const unavailable = NextResponse.json({ error: "Club setup isn't switched on yet. Run the 025 database change first." }, { status: 503 })
  const { data: existing, error: readError } = await admin.from('venue_settings').select('venue_slug').eq('venue_slug', slug).maybeSingle()
  if (isMissingTable(readError)) return unavailable
  if (readError) return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 })

  let error: any = null
  if (existing) {
    const update: any = { updated_at: new Date().toISOString() }
    if (wantsHours) update.hours = hours
    if (wantsOpen) update.is_open_for_booking = body.isOpen
    if (wantsGifts) update.gift_cards_on = body.giftCards
    ;({ error } = await admin.from('venue_settings').update(update).eq('venue_slug', slug))
  } else {
    // First time this club is set up. A club that already has courts is already
    // live (no row used to mean open), so saving its hours must not close it; a
    // brand-new club starts closed until its owner opens it.
    ;({ error } = await admin.from('venue_settings').insert({
      venue_slug: slug,
      is_open_for_booking: wantsOpen ? body.isOpen : (courtCount ?? 0) > 0,
      hours: wantsHours ? hours : null,
      ...(wantsGifts ? { gift_cards_on: body.giftCards } : {}),
    }))
  }
  if (isMissingTable(error)) return unavailable
  if (error) {
    console.error('Could not save venue settings', slug, error)
    return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 })
  }
  // A new club waits on "coming soon" after it's approved. The owner opening it for booking makes it live, and
  // everyone who asked to hear about it is told (as when the platform admin switches a club live). A club the
  // platform has switched off stays off.
  let told = 0, nowLive = false
  if (body.isOpen === true && (await clubStates())[slug] === 'soon') {
    nowLive = await setClubState(admin, slug, 'live')
    if (nowLive) told = await tellClubWaitlist(admin, slug, process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin)
  }
  // New hours never touch games already booked, so say how many now sit outside them.
  let outside = 0
  if (wantsHours) {
    const { data: courts } = await admin.from('courts').select('id').eq('venue_slug', slug)
    const { data: games } = courts?.length ? await allRows(admin.from('bookings').select('id, date, start_time, end_time').in('court_id', (courts as any[]).map(c => c.id)).in('status', ['pending', 'confirmed']).gte('date', venueClock(slug, Date.now()).date)) : { data: [] }
    outside = ((games ?? []) as any[]).filter(g => {
      if (gameHasEnded(g.date, g.end_time, slug, Date.now())) return false
      const h = dayHours(hours as WeekHours, g.date)
      return !h || toMinutes(g.start_time) < toMinutes(h.open) || toMinutes(g.end_time) > toMinutes(h.close)
    }).length
  }
  return NextResponse.json({ ok: true, ...(wantsHours ? { outside } : {}), ...(nowLive ? { live: true, told } : {}) })
}
