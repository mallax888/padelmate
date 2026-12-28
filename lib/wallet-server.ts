// Padel Wallet on the server. The money itself is the gift credit in lib/gift-cards-server.ts (one balance per club, held
// and spent the same way); this adds the other ways credit arrives, packs, sending it to a mate, and the history.
import { randomUUID } from 'node:crypto'
import { giftBalances, giftTablesMissing } from '@/lib/gift-cards-server'
import { addYears } from '@/lib/gift-cards'
import { CREDIT_YEARS, PACK_YEARS, type Pack } from '@/lib/wallet'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { getVenue, VENUES } from '@/lib/venues'
import { venueClock } from '@/lib/today'
import { withLink } from '@/lib/notify-links'
import { sendPushToUser } from '@/lib/push'
import { reportMoneyIssue } from '@/lib/report'
import { fmtClock } from '@/lib/clock'

// False until database change 083 has been run: nothing about the wallet shows, and money goes the ways it did before.
export async function walletReady(admin: any): Promise<boolean> {
  const { error } = await admin.from('booking_changes').select('id').limit(1)
  return !error
}

type Credit = { userId: string; venueSlug: string; cents: number; source: 'cancel' | 'change' | 'pack'; bookingId?: string | null; paidCents?: number; stripePaymentId?: string | null; sessionId?: string | null }
// Puts credit in someone's wallet at one club. Money back lasts a year; a pack, three.
export async function addCredit(admin: any, c: Credit): Promise<boolean> {
  if (c.cents <= 0) return false
  const now = new Date().toISOString(), today = venueClock(c.venueSlug, Date.now()).date
  const { data: p } = await admin.from('profiles').select('full_name, email').eq('id', c.userId).maybeSingle()
  const { error } = await admin.from('gift_cards').insert({
    code: `WL-${randomUUID().replace(/-/g, '')}`, venue_slug: c.venueSlug, amount_cents: c.cents, currency: currencyForVenueSlug(c.venueSlug),
    buyer_id: c.source === 'pack' ? c.userId : null, to_name: p?.full_name ?? 'Player', to_email: p?.email ?? '', status: 'paid', paid_at: now, sent_at: now,
    redeemed_by: c.userId, redeemed_at: now, expires_on: addYears(today, c.source === 'pack' ? PACK_YEARS : CREDIT_YEARS), source: c.source,
    booking_id: c.bookingId ?? null, paid_cents: c.paidCents ?? null, stripe_payment_id: c.stripePaymentId ?? null, stripe_session_id: c.sessionId ?? null,
  })
  if (!error) return true
  // The same cancellation or payment twice: it is already there.
  if (error.code === '23505') return true
  if (!giftTablesMissing(error) && !/source_check|schema cache|booking_id|paid_cents/.test(error.message ?? '')) reportMoneyIssue('Wallet credit could not be added', { userId: c.userId, bookingId: c.bookingId ?? undefined, cents: c.cents, error: error.message })
  return false
}

export async function loadPacks(admin: any, slugs: string[]): Promise<Record<string, Pack[]>> {
  if (!slugs.length) return {}
  const { data, error } = await admin.from('wallet_packs').select('id, venue_slug, pay_cents, credit_cents').in('venue_slug', slugs).eq('is_on', true).order('position')
  const by: Record<string, Pack[]> = {}
  if (!error) for (const r of (data ?? []) as any[]) (by[r.venue_slug] ??= []).push({ id: r.id, payCents: Number(r.pay_cents), creditCents: Number(r.credit_cents) })
  return by
}

export type WalletClub = { slug: string; name: string; cents: number; expiresOn: string | null }
export type WalletEntry = { id: string; slug: string; kind: 'gift' | 'reward' | 'pack' | 'cancel' | 'change' | 'mate' | 'game' | 'sent' | 'expired'; title: string; at: string; cents: number }
const first = (n: string | null | undefined, or: string) => (n ?? '').trim().split(/\s+/)[0] || or

export async function walletHistory(admin: any, userId: string, nowMs = Date.now()): Promise<WalletEntry[]> {
  const { data: cards } = await admin.from('gift_cards').select('*').eq('redeemed_by', userId).eq('status', 'paid').order('redeemed_at', { ascending: false }).limit(200)
  const list = (cards ?? []) as any[]
  if (!list.length) return []
  const { data: uses } = await admin.from('gift_card_uses').select('gift_card_id, booking_id, amount_cents, status, created_at, sent_to').in('gift_card_id', list.map(c => c.id))
  const spent = ((uses ?? []) as any[]).filter(u => u.status !== 'released' && Number(u.amount_cents) > 0)
  const bookingIds = Array.from(new Set(spent.map(u => u.booking_id).filter(Boolean))), mates = Array.from(new Set(spent.map(u => u.sent_to).filter(Boolean)))
  const [{ data: games }, { data: people }] = await Promise.all([
    bookingIds.length ? admin.from('bookings').select('id, date, start_time, courts(name)').in('id', bookingIds) : { data: [] },
    mates.length ? admin.from('profiles').select('id, nickname, full_name').in('id', mates) : { data: [] },
  ])
  const game = new Map<string, any>(((games ?? []) as any[]).map(g => [g.id, g])), mate = new Map<string, any>(((people ?? []) as any[]).map(p => [p.id, p])), slugOf = new Map<string, string>(list.map(c => [c.id, c.venue_slug]))
  const out: WalletEntry[] = []
  for (const c of list) {
    const kind = (c.source ?? 'sold') === 'sold' ? 'gift' : c.source as WalletEntry['kind']
    const title = kind === 'gift' ? `Gift from ${first(c.buyer_name, 'a friend')}` : kind === 'reward' ? 'Bring a friend' : kind === 'pack' ? 'Pack' : kind === 'cancel' ? 'Cancelled game' : kind === 'mate' ? `From ${first(c.buyer_name, 'a mate')}` : 'Moved to a cheaper time'
    out.push({ id: c.id, slug: c.venue_slug, kind, title, at: c.redeemed_at ?? c.created_at, cents: Number(c.amount_cents) })
    const left = Number(c.amount_cents) - spent.filter(u => u.gift_card_id === c.id).reduce((s, u) => s + Number(u.amount_cents), 0)
    if (left > 0 && c.expires_on && c.expires_on < venueClock(c.venue_slug, nowMs).date) out.push({ id: `${c.id}-x`, slug: c.venue_slug, kind: 'expired', title: 'Ran out', at: `${c.expires_on}T12:00:00Z`, cents: -left })
  }
  // One line for each game or send, however many bits of credit it took.
  const lines = new Map<string, WalletEntry>()
  for (const u of spent) {
    const sent = u.status === 'sent', key = sent ? `sent:${u.sent_to}:${u.created_at}` : `game:${u.booking_id}`, g = game.get(u.booking_id)
    const e = lines.get(key) ?? { id: key, slug: slugOf.get(u.gift_card_id)!, kind: sent ? 'sent' as const : 'game' as const, title: sent ? `Sent to ${first(mate.get(u.sent_to)?.nickname ?? mate.get(u.sent_to)?.full_name, 'a mate')}` : g ? `${g.courts?.name ?? 'Court'}, ${fmtClock(g.start_time)}` : 'Game', at: u.created_at, cents: 0 }
    e.cents -= Number(u.amount_cents)
    lines.set(key, e)
  }
  return [...out, ...Array.from(lines.values())].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 30)
}

export async function walletClubs(admin: any, userId: string, home: string | null): Promise<WalletClub[]> {
  const list = (await giftBalances(admin, userId)).map(b => ({ slug: b.venueSlug, name: getVenue(b.venueSlug).name, cents: b.cents, expiresOn: b.expiresOn }))
  if (home && VENUES.some(v => v.slug === home) && !list.some(c => c.slug === home)) list.push({ slug: home, name: getVenue(home).name, cents: 0, expiresOn: null })
  // Your own club first, then the biggest balance.
  return list.sort((a, b) => Number(b.slug === home) - Number(a.slug === home) || b.cents - a.cents)
}

export async function tellWallet(admin: any, userId: string, title: string, message: string): Promise<void> {
  try { await admin.from('notifications').insert({ user_id: userId, type: withLink('wallet', '/wallet'), message: message.slice(0, 500) }) } catch { /* best effort */ }
  try { await sendPushToUser(admin, userId, { title, body: message.slice(0, 140), url: '/wallet' }) } catch { /* best effort */ }
}

// Credit that runs out within 30 days: told once, in the daytime at the club. Run by the scheduled jobs.
export async function warnExpiringCredit(admin: any, nowMs = Date.now()): Promise<number> {
  const soon = new Date(nowMs + 30 * 86400000).toISOString().slice(0, 10), today = new Date(nowMs).toISOString().slice(0, 10)
  const { data: cards, error } = await admin.from('gift_cards').select('id, venue_slug, amount_cents, redeemed_by, expires_on').eq('status', 'paid').is('warned_at', null).not('redeemed_by', 'is', null).gte('expires_on', today).lte('expires_on', soon).limit(200)
  if (error || !cards?.length) return 0
  const { data: uses } = await admin.from('gift_card_uses').select('gift_card_id, amount_cents, status').in('gift_card_id', (cards as any[]).map(c => c.id))
  const due = new Map<string, { user: string; slug: string; cents: number; on: string }>()
  for (const c of cards as any[]) {
    const h = venueClock(c.venue_slug, nowMs).hour
    if (h < 9 || h >= 20) continue
    const { data: mine } = await admin.from('gift_cards').update({ warned_at: new Date(nowMs).toISOString() }).eq('id', c.id).is('warned_at', null).select('id').maybeSingle()
    const left = Number(c.amount_cents) - ((uses ?? []) as any[]).filter(u => u.gift_card_id === c.id && u.status !== 'released').reduce((s, u) => s + Number(u.amount_cents), 0)
    if (!mine || left <= 0) continue
    const k = `${c.redeemed_by}|${c.venue_slug}`, d = due.get(k) ?? { user: c.redeemed_by, slug: c.venue_slug, cents: 0, on: c.expires_on }
    d.cents += left; if (c.expires_on < d.on) d.on = c.expires_on
    due.set(k, d)
  }
  for (const d of Array.from(due.values())) {
    const amount = formatPrice(d.cents / 100, currencyForVenueSlug(d.slug)), day = new Intl.DateTimeFormat('en-NZ', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d.on + 'T00:00:00Z'))
    await tellWallet(admin, d.user, 'Use it before it runs out', `You have ${amount} to play with at ${getVenue(d.slug).name}, and it starts to run out on ${day}.`)
  }
  return due.size
}

// For the owner: packs sold this month at the club, and all the credit players there still have to spend.
export type PackStats = { sold: number; paidCents: number; owedCents: number }
export async function packSettings(admin: any, slug: string): Promise<{ packs: { pay: number; get: number; on: boolean }[]; stats: PackStats } | null> {
  const { data: packs, error } = await admin.from('wallet_packs').select('pay_cents, credit_cents, is_on').eq('venue_slug', slug).order('position')
  if (error) return null // before database change 083
  const today = venueClock(slug, Date.now()).date
  const { data: cards } = await admin.from('gift_cards').select('id, source, amount_cents, paid_cents, paid_at, expires_on').eq('venue_slug', slug).eq('status', 'paid')
  const live = ((cards ?? []) as any[]).filter(c => !c.expires_on || c.expires_on >= today)
  const { data: uses } = live.length ? await admin.from('gift_card_uses').select('gift_card_id, amount_cents, status, gift_cards!inner(venue_slug)').eq('gift_cards.venue_slug', slug).neq('status', 'released') : { data: [] }
  const ids = new Set(live.map(c => c.id)), spent = ((uses ?? []) as any[]).filter(u => ids.has(u.gift_card_id)).reduce((s, u) => s + Number(u.amount_cents), 0)
  const month = ((cards ?? []) as any[]).filter(c => c.source === 'pack' && venueClock(slug, Date.parse(c.paid_at)).date.slice(0, 7) === today.slice(0, 7))
  return {
    packs: ((packs ?? []) as any[]).map(p => ({ pay: Number(p.pay_cents) / 100, get: Number(p.credit_cents) / 100, on: p.is_on })),
    stats: { sold: month.length, paidCents: month.reduce((s, c) => s + Number(c.paid_cents ?? 0), 0), owedCents: Math.max(0, live.reduce((s, c) => s + Number(c.amount_cents), 0) - spent) },
  }
}
