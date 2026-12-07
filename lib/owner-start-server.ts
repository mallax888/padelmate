// Server-only: what the owner's set-up needs to know about a club, read with the service client.
import { connectOn } from '@/lib/connect-rules'
import { isRunBy, type RunBy, type StartFacts } from '@/lib/owner-start'
import { covers, type Reach } from '@/lib/team'
import { VENUES } from '@/lib/venues'
import { pickAdminClub } from '@/lib/admin-club-server'
import type { VenueSettingsMap } from '@/lib/venue-settings'

// The owner's answer to "who runs the club?" (database 059). Before 059 is run: no answer, and `ready` false.
export async function loadRunBy(admin: any, slug: string): Promise<{ runBy: RunBy | null; ready: boolean }> {
  const { data, error } = await admin.from('venue_settings').select('run_by').eq('venue_slug', slug).maybeSingle()
  if (error) return { runBy: null, ready: false }
  return { runBy: isRunBy(data?.run_by) ? data.run_by : null, ready: true }
}

export async function loadStartFacts(admin: any, slug: string, settings: VenueSettingsMap): Promise<StartFacts & { ready: boolean }> {
  const [run, bank, staff, invites, courts, booking] = await Promise.all([
    loadRunBy(admin, slug),
    admin.from('club_stripe_accounts').select('charges_enabled').eq('venue_slug', slug).maybeSingle(),
    admin.from('profiles').select('full_name, nickname').eq('role', 'staff').eq('managed_venue_slug', slug).limit(5),
    admin.from('team_invites').select('id').eq('managed_venue_slug', slug).eq('role', 'staff').is('used_at', null).is('cancelled_at', null).gt('expires_at', new Date().toISOString()).limit(5),
    admin.from('courts').select('id').eq('venue_slug', slug).eq('is_active', true),
    admin.from('bookings').select('id, courts!inner(venue_slug)').eq('courts.venue_slug', slug).neq('status', 'blocked').limit(1),
  ])
  const first = ((staff.data ?? []) as any[])[0]
  return {
    ready: run.ready,
    runBy: run.runBy,
    bankOn: connectOn(),
    bankDone: !!(bank.data as any)?.charges_enabled,
    managers: (staff.data ?? []).length,
    invites: invites.error ? 0 : (invites.data ?? []).length,
    managerName: first ? String(first.nickname ?? first.full_name ?? '').split(' ')[0] || null : null,
    courts: (courts.data ?? []).length,
    hoursSet: !!settings[slug]?.hours,
    firstBooking: (booking.data ?? []).length > 0,
  }
}

// The club an owner's set-up is about: any club in their reach, courts or not (a brand-new club has none yet).
export async function ownerSetupClub(caller: { reach: Reach; homeVenueSlug: string | null }, wanted?: string | null): Promise<{ clubs: { slug: string; name: string }[]; slug: string | null }> {
  const clubs = VENUES.filter(v => covers(caller.reach, { kind: 'club', venueSlug: v.slug })).map(v => ({ slug: v.slug, name: v.name }))
  if (!clubs.length) return { clubs, slug: null }
  const slug = await pickAdminClub(clubs.map(c => c.slug), { wanted, managed: caller.reach.venueSlug, home: caller.homeVenueSlug })
  return { clubs, slug }
}
