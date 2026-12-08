// Which clubs players can find and book: the ones switched on in Clubs and fees (venue_settings.is_live). Server only.
// Before the database update that adds the switch (048) is run, every club in the app's list counts as live, as before.
import { createAdminClient } from '@/lib/supabase-admin'
import { VENUES } from '@/lib/venues'
import { syncClubs } from '@/lib/clubs-sync'

export async function liveClubSlugs(): Promise<string[]> {
  await syncClubs()
  const { data, error } = await (createAdminClient() as any).from('venue_settings').select('venue_slug').eq('is_live', true)
  if (error) return VENUES.filter(v => v.isLive).map(v => v.slug)
  const on = new Set(((data ?? []) as any[]).map(r => r.venue_slug as string))
  return VENUES.filter(v => on.has(v.slug)).map(v => v.slug)
}

export async function isClubLive(slug: string | null | undefined): Promise<boolean> {
  await syncClubs()
  return !!slug && (await liveClubSlugs()).includes(slug)
}

export type ClubState = 'off' | 'soon' | 'live'

// Every club's state: live (bookable), soon (shown with "Tell me when it opens") or off (hidden). Before 049 there is
// no "soon"; before 048 every club in the list is live.
export async function clubStates(): Promise<Record<string, ClubState>> {
  await syncClubs()
  const admin = createAdminClient() as any
  let { data, error } = await admin.from('venue_settings').select('venue_slug, is_live, coming_soon')
  if (error) ({ data, error } = await admin.from('venue_settings').select('venue_slug, is_live'))
  const out: Record<string, ClubState> = {}
  for (const v of VENUES) out[v.slug] = error ? (v.isLive ? 'live' : 'off') : 'off'
  if (!error) for (const r of (data ?? []) as any[]) if (r.venue_slug in out) out[r.venue_slug] = r.is_live ? 'live' : r.coming_soon ? 'soon' : 'off'
  return out
}

export async function soonClubSlugs(): Promise<string[]> {
  await syncClubs()
  const states = await clubStates()
  return VENUES.filter(v => states[v.slug] === 'soon').map(v => v.slug)
}

// Switch a club on or off for players. Only the club's row in venue_settings changes; a new row keeps the usual
// defaults (open for booking). Returns false when the switch can't be saved (048 not run yet).
export async function setClubLive(admin: any, slug: string, live: boolean): Promise<boolean> {
  return setClubState(admin, slug, live ? 'live' : 'off')
}

// Set a club to off, coming soon or live. "Soon" needs 049; off and live need 048.
export async function setClubState(admin: any, slug: string, state: ClubState): Promise<boolean> {
  const fields: Record<string, unknown> = { is_live: state === 'live' }
  if (state === 'soon' || state === 'live') fields.coming_soon = state === 'soon'
  const { data: row } = await admin.from('venue_settings').select('venue_slug').eq('venue_slug', slug).maybeSingle()
  let { error } = row
    ? await admin.from('venue_settings').update({ ...fields, updated_at: new Date().toISOString() }).eq('venue_slug', slug)
    : await admin.from('venue_settings').insert({ venue_slug: slug, ...fields })
  if (error && state === 'off') {
    ({ error } = row ? await admin.from('venue_settings').update({ is_live: false }).eq('venue_slug', slug) : await admin.from('venue_settings').insert({ venue_slug: slug, is_live: false }))
  } else if (!error && state === 'off') {
    await admin.from('venue_settings').update({ coming_soon: false }).eq('venue_slug', slug)
  }
  return !error
}
