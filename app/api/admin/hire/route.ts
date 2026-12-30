import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { VENUES } from '@/lib/venues'
import { checkSettings } from '@/lib/hire-rules'
import { loadHireSettings, saveHireSettings } from '@/lib/hire-server'
import { firstName, noteOwners } from '@/lib/owner-notes-server'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'

// Club settings › Hire: switch it on or off, prices, and how many rackets. Owners and managers; when a manager changes
// a price, the owners get a short note (as for coaches and courts).
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 })
  if (caller.role !== 'admin' && caller.role !== 'staff') return NextResponse.json({ error: 'Only an investor can change hire.' }, { status: 403 })
  const b = await request.json().catch(() => ({}))
  const slug = b?.venueSlug
  if (typeof slug !== 'string' || !VENUES.some(v => v.slug === slug)) return NextResponse.json({ error: 'Unknown club.' }, { status: 400 })
  if (!covers(caller.reach, { kind: 'club', venueSlug: slug })) return NextResponse.json({ error: 'That club is outside your reach.' }, { status: 403 })
  const check = checkSettings(b)
  if ('error' in check) return NextResponse.json({ error: check.error }, { status: 400 })
  const admin = createAdminClient() as any
  const before = caller.role === 'staff' ? await loadHireSettings(admin, slug) : null
  const saved = await saveHireSettings(admin, slug, check.value)
  if ('missing' in saved || !saved.ok) return NextResponse.json({ error: (saved as any).missing ? 'Hire isn’t switched on yet. Run the 078 database change first.' : 'Could not save. Please try again.' }, { status: (saved as any).missing ? 503 : 500 })
  const v = check.value
  if (caller.role === 'staff' && before && (before.racketPrice !== v.racketPrice || before.ballsPrice !== v.ballsPrice)) {
    const money = (n: number) => formatPrice(n, currencyForVenueSlug(slug))
    const list = [v.racketPrice != null && `rackets ${money(v.racketPrice)}`, v.ballsPrice != null && `balls ${money(v.ballsPrice)}`].filter(Boolean).join(', ') || 'no prices'
    await noteOwners(admin, slug, `${firstName(caller.name)} changed hire prices: ${list}.`, { type: 'price_change', byId: caller.id })
  }
  return NextResponse.json({ ok: true })
}
