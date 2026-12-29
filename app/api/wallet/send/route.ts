import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { getVenue, VENUES } from '@/lib/venues'
import { tellWallet } from '@/lib/wallet-server'
import { splitOn } from '@/lib/club-access'
import { DELETED_NAME } from '@/lib/deleted'
import { syncClubs } from '@/lib/clubs-sync'

// Send wallet credit to another player, to spend at the same club. All of it or nothing (wallet_send, change 083), and it
// can't be turned back into money.
export async function POST(request: Request) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const body = await request.json().catch(() => ({})), slug = String(body.venueSlug ?? ''), cents = Number(body.cents), to = String(body.toId ?? '')
  if (!VENUES.some(v => v.slug === slug)) return NextResponse.json({ error: 'Pick a club' }, { status: 400 })
  if (!Number.isInteger(cents) || cents < 100) return NextResponse.json({ error: `The least you can send is ${formatPrice(1, currencyForVenueSlug(slug))}` }, { status: 400 })
  if (!/^[0-9a-f-]{36}$/i.test(to) || to === session.user.id) return NextResponse.json({ error: 'Pick who gets it' }, { status: 400 })
  const message = String(body.message ?? '').trim().slice(0, 140) || null
  const admin = createAdminClient() as any
  const { data: mate } = await admin.from('profiles').select('id, full_name, nickname, role').eq('id', to).maybeSingle()
  if (!mate || mate.full_name === DELETED_NAME || mate.role === 'staff' || (splitOn() && mate.role === 'admin')) return NextResponse.json({ error: 'That player can\u2019t be sent credit' }, { status: 404 })
  const { data: sent, error } = await admin.rpc('wallet_send', { p_from: session.user.id, p_to: to, p_venue: slug, p_cents: cents, p_message: message })
  if (error) { console.error('wallet_send failed', error); return NextResponse.json({ error: 'Could not send it. Please try again.' }, { status: 500 }) }
  if (Number(sent) !== cents) return NextResponse.json({ error: 'You don\u2019t have that much to send at this club.' }, { status: 400 })
  const { data: me } = await admin.from('profiles').select('full_name, nickname').eq('id', session.user.id).maybeSingle()
  const amount = formatPrice(cents / 100, currencyForVenueSlug(slug)), who = (me?.nickname || me?.full_name || 'A mate').trim().split(/\s+/)[0]
  await tellWallet(admin, to, `${who} sent you ${amount}`, `${who} sent you ${amount} to play with at ${getVenue(slug).name}.${message ? ` “${message}”` : ''}`)
  return NextResponse.json({ ok: true, name: (mate.nickname || mate.full_name || 'Your mate').trim().split(/\s+/)[0] })
}
