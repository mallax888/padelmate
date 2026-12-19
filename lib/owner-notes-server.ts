// Server-only: the owners of a club, and a short in-app note to them ("Sam added Jo as a manager"). Owners hand the
// day-to-day work to their managers; these notes keep them in the loop without asking them to do anything.
import { covers, reachOf } from '@/lib/team'
import { platformAdminEmails } from '@/lib/fee-changes'
import { accessHolders } from '@/lib/multi-club-server'

export type ClubOwner = { id: string; email: string | null; name: string | null }

// Owners given this club (or its country). Owners with no limit (the people running PadelTech) are left out, and so,
// when `skipNamed`, are the people named in PLATFORM_ADMIN_EMAILS.
export async function clubOwners(admin: any, venueSlug: string, opts: { skipNamed?: boolean } = {}): Promise<ClubOwner[]> {
  const { data } = await admin.from('profiles').select('id, email, full_name, nickname, managed_venue_slug, managed_country').eq('role', 'admin')
  const named = opts.skipNamed ? platformAdminEmails() : []
  // Investors running several clubs (072) may be looking at another one right now: club_access still counts them.
  const listed = await accessHolders(admin, venueSlug)
  return ((data ?? []) as any[])
    .filter(p => (listed.has(p.id) || ((p.managed_venue_slug || p.managed_country) && covers(reachOf(p), { kind: 'club', venueSlug }))) && !named.includes(String(p.email ?? '').toLowerCase()))
    .map(p => ({ id: p.id, email: p.email ?? null, name: p.nickname ?? p.full_name?.split(' ')[0] ?? null }))
}

// A bell note to every owner of the club except the person who did the thing. Never throws.
export async function noteOwners(admin: any, venueSlug: string, message: string, o: { type: string; byId?: string | null }): Promise<number> {
  try {
    const owners = (await clubOwners(admin, venueSlug)).filter(p => p.id !== o.byId)
    if (!owners.length) return 0
    await admin.from('notifications').insert(owners.map(p => ({ user_id: p.id, type: o.type, message: message.slice(0, 500) })))
    return owners.length
  } catch (err) { console.error('Could not note owners', venueSlug, err); return 0 }
}

// First name of the person making a change, for the note.
export const firstName = (name: string | null | undefined): string => (name ?? '').trim().split(/\s+/)[0] || 'A manager'
