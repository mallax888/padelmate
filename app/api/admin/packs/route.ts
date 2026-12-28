import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { VENUES } from '@/lib/venues'
import { checkPacks } from '@/lib/wallet'
import { syncClubs } from '@/lib/clubs-sync'

// Club settings → Packs: what each pack costs and gives. The owner's to set, like gift cards. Changing a pack never touches
// credit people already have.
export async function POST(request: Request) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (caller.role !== 'admin') return NextResponse.json({ error: 'Only an investor can change packs.' }, { status: 403 })
  const body = await request.json().catch(() => ({})), slug = String(body.venueSlug ?? '')
  if (!VENUES.some(v => v.slug === slug)) return NextResponse.json({ error: 'Unknown club.' }, { status: 400 })
  if (!covers(caller.reach, { kind: 'club', venueSlug: slug })) return NextResponse.json({ error: 'That club is outside your reach.' }, { status: 403 })
  const r = checkPacks(body.packs)
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: 400 })
  const admin = createAdminClient() as any
  const { data: old, error: readError } = await admin.from('wallet_packs').select('id').eq('venue_slug', slug)
  if (readError) return NextResponse.json({ error: 'Packs need the 083 database change. Run it, then try again.' }, { status: 503 })
  if (r.value.length) {
    const { error } = await admin.from('wallet_packs').insert(r.value.map((p, i) => ({ venue_slug: slug, pay_cents: p.pay * 100, credit_cents: p.get * 100, is_on: p.on, position: i })))
    if (error) return NextResponse.json({ error: 'Could not save the packs.' }, { status: 500 })
  }
  // The old list goes only once the new one is in. (Nothing refers to a pack: credit keeps its own amounts.)
  if (old?.length) await admin.from('wallet_packs').delete().in('id', (old as any[]).map(o => o.id))
  return NextResponse.json({ ok: true })
}
