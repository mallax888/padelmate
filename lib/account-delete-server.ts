// Server-only: "Delete my account" (067_account_deletion.sql). The login is closed for good and the person's details
// are removed; bare booking and payment records stay under "Deleted player" (tax law keeps them 7 years, and other
// players' match history points at them). Club team accounts are closed by PadelTech instead, so a club isn't left
// without an owner or manager by accident.
import { closeGaps } from '@/lib/ladder-server'
import { randomBytes } from 'node:crypto'
import { DELETED_NAME } from '@/lib/deleted'

export type DeleteCheck = { ok: true } | { ok: false; reason: 'team' | 'upcoming'; message: string; count?: number }

const todayNZ = () => new Date(Date.now() + 13 * 3600000).toISOString().slice(0, 10)

export async function canDelete(admin: any, userId: string): Promise<DeleteCheck> {
  const { data: p } = await admin.from('profiles').select('role').eq('id', userId).maybeSingle()
  if (p && p.role !== 'member') return { ok: false, reason: 'team', message: 'Club team accounts are closed by PadelTech. Use Contact us and we’ll sort it out with your club.' }
  const from = new Date(Date.now() - 86400000).toISOString().slice(0, 10) // yesterday, so no club's "today" is missed
  const [{ data: own }, { data: joined }] = await Promise.all([
    admin.from('bookings').select('id, date').eq('user_id', userId).in('status', ['confirmed', 'pending']).gte('date', from),
    admin.from('booking_splits').select('status, bookings!inner(id, date, status)').eq('user_id', userId).gte('bookings.date', from).in('bookings.status', ['confirmed', 'pending']),
  ])
  const today = todayNZ()
  // A tournament or league still to come: leaving it first gives the spot (and any refund) back properly.
  const [{ data: entries }, { data: pairs }] = await Promise.all([
    admin.from('tournament_entries').select('tournaments!inner(name, date, status)').eq('user_id', userId).in('status', ['paying', 'paid', 'waiting', 'offered']).in('tournaments.status', ['draft', 'in_progress']).gte('tournaments.date', today),
    admin.from('league_teams').select('leagues!inner(name, status)').or(`player1.eq.${userId},player2.eq.${userId}`).neq('status', 'withdrawn').in('leagues.status', ['signup', 'running']),
  ])
  const event = (entries as any[])?.[0]?.tournaments?.name ?? (pairs as any[])?.[0]?.leagues?.name
  if (event) return { ok: false, reason: 'upcoming', message: `You’re in ${event}. Leave it first (or ask the club to take you out), then come back here.` }
  const n = ((own ?? []) as any[]).filter(b => b.date >= today).length
    + ((joined ?? []) as any[]).filter(s => s.status !== 'cancelled' && s.status !== 'declined' && s.bookings?.date >= today).length
  if (n) return { ok: false, reason: 'upcoming', count: n, message: `You have ${n} upcoming ${n === 1 ? 'game' : 'games'}. Cancel ${n === 1 ? 'it' : 'them'} in My bookings first (the usual refund rules apply), or wait until ${n === 1 ? 'it’s' : 'they’ve been'} played.` }
  return { ok: true }
}

export async function deleteAccount(admin: any, userId: string): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const check = await canDelete(admin, userId)
  if (check.ok === false) return { ok: false, status: 409, error: check.message }
  // 1. Close the login first: if this fails, nothing else changes.
  const { error: authError } = await admin.auth.admin.updateUserById(userId, {
    email: `deleted-${userId}@deleted.padeltech.invalid`,
    password: randomBytes(24).toString('base64url'),
    user_metadata: {},
    ban_duration: '876000h',
  })
  if (authError) return { ok: false, status: 500, error: 'Could not close the account. Please try again or use Contact us.' }
  // 2. Remove their details. Bookings, payments and match results stay, under "Deleted player".
  const now = new Date().toISOString()
  const { error } = await admin.from('profiles').update({
    full_name: DELETED_NAME, nickname: null, email: null, phone: null, avatar_url: null, bio: null,
    home_venue_slug: null, membership_tier: 'casual', deleted_at: now,
  }).eq('id', userId)
  if (error) return { ok: false, status: /deleted_at/.test(String(error.message)) ? 503 : 500, error: /deleted_at/.test(String(error.message)) ? "Account deletion isn't switched on yet. Run the 067 database change first." : 'Could not finish deleting the account. Please use Contact us.' }
  // 3. Clear what only served them. Each is best effort: a table that doesn't exist yet is simply skipped.
  const wipe = async (table: string, col = 'user_id') => { await admin.from(table).delete().eq(col, userId).then(() => null, () => null) }
  const { data: onLadders } = await admin.from('ladder_entries').select('ladder_id').eq('player_id', userId).then((x: any) => x, () => ({ data: [] }))
  await Promise.all([
    wipe('profile_photos'), wipe('push_subscriptions'), wipe('native_push_tokens'), wipe('notifications'), wipe('idea_nudges'), wipe('result_skips'),
    wipe('waitlist'), wipe('club_waitlist'), wipe('ladder_entries', 'player_id'), wipe('ball_boy_notes'), wipe('ball_boy_tells'),
  ])
  await closeGaps(admin, ((onLadders ?? []) as any[]).map(e => e.ladder_id)).catch(() => null) // everyone below moves up a place
  await admin.from('regulars').update({ status: 'stopped', stopped_at: now }).eq('user_id', userId).eq('status', 'active').then(() => null, () => null)
  return { ok: true }
}
