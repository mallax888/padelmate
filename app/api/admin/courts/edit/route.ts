import { venueClock } from '@/lib/today'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { firstName, noteOwners } from '@/lib/owner-notes-server'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { gameHasEnded } from '@/lib/game-over'
import { exactly } from '@/lib/club-server'
import { formatDate } from '@/lib/utils'

// Rename a court, say what kind it is, change its prices (or every court's at once), or close / reopen it. Owners and managers, inside their
// reach; when a manager changes a price, the club's owners get a note. A court can't be closed while it has games
// coming up.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (caller.role !== 'admin' && caller.role !== 'staff') return NextResponse.json({ error: 'Only the club team can change courts.' }, { status: 403 })
  const b = await request.json().catch(() => ({}))
  if (typeof b?.courtId !== 'string') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const admin = createAdminClient() as any
  const { data: court } = await admin.from('courts').select('id, name, venue_slug, price_per_hour, price_per_hour_peak').eq('id', b.courtId).maybeSingle()
  if (!court) return NextResponse.json({ error: 'We could not find that court.' }, { status: 404 })
  if (!covers(caller.reach, { kind: 'club', venueSlug: court.venue_slug })) return NextResponse.json({ error: 'That club is outside your reach.' }, { status: 403 })

  const update: Record<string, unknown> = {}
  if (b.name !== undefined) {
    const name = typeof b.name === 'string' ? b.name.trim() : ''
    if (!name || name.length > 40) return NextResponse.json({ error: 'A court needs a name (40 letters at most).' }, { status: 400 })
    const { data: clash } = await admin.from('courts').select('id').eq('venue_slug', court.venue_slug).ilike('name', exactly(name)).neq('id', court.id).limit(1)
    if ((clash ?? []).length) return NextResponse.json({ error: `${name} already exists at this club.` }, { status: 400 })
    update.name = name
  }
  if (b.isIndoor !== undefined) {
    if (typeof b.isIndoor !== 'boolean') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
    update.is_indoor = b.isIndoor
  }
  if (b.type !== undefined) {
    const type = typeof b.type === 'string' ? b.type.trim() : ''
    if (!type || type.length > 40) return NextResponse.json({ error: 'Choose the kind of court.' }, { status: 400 })
    update.type = type
  }
  if (b.description !== undefined) {
    const about = typeof b.description === 'string' ? b.description.trim() : ''
    if (about.length > 120) return NextResponse.json({ error: 'Keep the line about it under 120 letters.' }, { status: 400 })
    update.description = about || null
  }
  if (b.everyCourt !== undefined && (b.everyCourt !== true || b.pricePerHour === undefined || b.pricePerHourPeak === undefined)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  if (b.pricePerHour !== undefined) {
    const p = Number(b.pricePerHour)
    if (!Number.isFinite(p) || p <= 0 || p > 10000) return NextResponse.json({ error: 'Enter a price per hour.' }, { status: 400 })
    update.price_per_hour = Math.round(p * 100) / 100
  }
  if (b.pricePerHourPeak !== undefined) {
    const k = b.pricePerHourPeak === null || b.pricePerHourPeak === '' ? null : Number(b.pricePerHourPeak)
    if (k !== null && (!Number.isFinite(k) || k <= 0 || k > 10000)) return NextResponse.json({ error: 'Check the peak price.' }, { status: 400 })
    update.price_per_hour_peak = k === null ? null : Math.round(k * 100) / 100
  }
  if (b.isActive !== undefined) {
    if (typeof b.isActive !== 'boolean') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
    if (b.isActive === false) {
      const today = venueClock(court.venue_slug, Date.now()).date // the club's today (UTC is a day behind each NZ morning)
      const { data: games } = await admin.from('bookings').select('date, start_time, end_time').eq('court_id', court.id).gte('date', today).in('status', ['pending', 'confirmed']).limit(1000)
      const count = ((games ?? []) as any[]).filter(g => !gameHasEnded(g.date, g.end_time ?? g.start_time, court.venue_slug, Date.now())).length // this morning's games are over
      if (count > 0) return NextResponse.json({ error: `${court.name} has ${count} ${count === 1 ? 'game' : 'games'} coming up. Move or cancel them first, or block the times on the Board.` }, { status: 409 })
      const { count: left } = await admin.from('courts').select('id', { count: 'exact', head: true }).eq('venue_slug', court.venue_slug).eq('is_active', true).neq('id', court.id)
      if ((left ?? 0) === 0) return NextResponse.json({ error: 'A club needs at least one open court.' }, { status: 400 })
      // A tournament or league that hasn't started yet has this court down for its games: say so, and let them decide.
      if (b.anyway !== true) {
        const [{ data: cups }, { data: leagues }] = await Promise.all([
          admin.from('tournaments').select('name, date').eq('venue_slug', court.venue_slug).in('status', ['draft', 'in_progress']).gte('date', today).contains('court_ids', [court.id]).order('date').limit(1),
          admin.from('leagues').select('name').eq('venue_slug', court.venue_slug).in('status', ['signup', 'running']).contains('court_ids', [court.id]).limit(1),
        ])
        const cup = cups?.[0], league = leagues?.[0]
        if (cup || league) return NextResponse.json({ confirm: true, error: cup ? `${court.name} is one of the courts for ${cup.name} on ${formatDate(cup.date)}.` : `${court.name} is one of the courts for ${league.name}.` }, { status: 409 })
      }
    }
    update.is_active = b.isActive
  }
  if (!Object.keys(update).length) return NextResponse.json({ error: 'Nothing to save.' }, { status: 400 })
  const { error } = await admin.from('courts').update(update).eq('id', court.id)
  if (error) { console.error('Could not change court', court.id, error); return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 }) }
  // The same prices for every court at this club.
  let others = 0
  if (b.everyCourt) {
    const prices = { price_per_hour: update.price_per_hour, price_per_hour_peak: update.price_per_hour_peak }
    const { data: rest } = await admin.from('courts').select('id, price_per_hour, price_per_hour_peak').eq('venue_slug', court.venue_slug).neq('id', court.id)
    const moved = ((rest ?? []) as any[]).filter(c => Number(c.price_per_hour) !== prices.price_per_hour || (c.price_per_hour_peak == null ? null : Number(c.price_per_hour_peak)) !== prices.price_per_hour_peak)
    if (moved.length) {
      const { error: e } = await admin.from('courts').update(prices).in('id', moved.map(c => c.id))
      if (e) { console.error('Could not price every court', court.venue_slug, e); return NextResponse.json({ error: `${court.name} is saved, but the other courts are not. Please try again.` }, { status: 500 }) }
      others = moved.length
    }
  }
  const priceMoved = others > 0
    || ('price_per_hour' in update && Number(update.price_per_hour) !== Number(court.price_per_hour))
    || ('price_per_hour_peak' in update && (update.price_per_hour_peak == null ? null : Number(update.price_per_hour_peak)) !== (court.price_per_hour_peak == null ? null : Number(court.price_per_hour_peak)))
  if (caller.role === 'staff' && priceMoved) {
    const money = (n: number) => formatPrice(n, currencyForVenueSlug(court.venue_slug))
    const off = Number(update.price_per_hour ?? court.price_per_hour), peak = 'price_per_hour_peak' in update ? update.price_per_hour_peak : court.price_per_hour_peak
    await noteOwners(admin, court.venue_slug, `${firstName(caller.name)} changed ${b.everyCourt ? "every court's" : `${court.name}'s`} price to ${money(off)}/hr${peak != null ? `, ${money(Number(peak))} at peak` : ''}.`, { type: 'price_change', byId: caller.id })
  }
  return NextResponse.json({ ok: true })
}
