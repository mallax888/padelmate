// The courts a tournament is played on. They are the club's own (Courts in the club's menu): their names, how many there
// are, and which are closed. Tournaments set up before that kept the ids of a fixed list, so those are still understood.
import { getVenue } from '@/lib/venues'

export async function clubCourts(admin: any, slugs: string[]): Promise<{ id: string; name: string; venue_slug: string }[]> {
  if (!slugs.length) return []
  const { data } = await admin.from('courts').select('id, name, venue_slug').in('venue_slug', slugs).eq('is_active', true).order('name')
  return ((data ?? []) as any[]).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
}

// Court id → name, closed courts included (a finished tournament still names them).
export async function courtNamesFor(admin: any, slug: string): Promise<Record<string, string>> {
  const out: Record<string, string> = Object.fromEntries((getVenue(slug)?.courts ?? []).map(c => [c.id, c.name]))
  const { data } = await admin.from('courts').select('id, name').eq('venue_slug', slug)
  for (const c of (data ?? []) as any[]) out[c.id] = c.name
  return out
}
