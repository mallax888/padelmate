// Server-only helpers for the Team routes and page. The caller is always
// identified from their own session; the service-role client is used only after
// that, because changing someone's role is not something row-level security lets
// a staff account do (and shouldn't).
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { reachOf, type Reach } from '@/lib/team'
import { syncClubs } from '@/lib/clubs-sync'

export type TeamCaller = { id: string; role: string; reach: Reach; homeVenueSlug: string | null; name: string | null; seesMoney: boolean; email: string | null }

export async function loadTeamCaller(): Promise<TeamCaller | null> {
  await syncClubs()
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return null
  const { data: p } = await supabase
    .from('profiles')
    .select('role, nickname, full_name, home_venue_slug, managed_venue_slug, managed_country')
    .eq('id', session.user.id)
    .single()
  if (!p) return null
  // "Can see today's money" (database 056). Read on its own so a database without the column still signs people in.
  let seesMoney = false
  if ((p as any).role === 'staff') {
    // Players can't read this column (profiles' columns are granted one by one), so it is read by the server, for this person only.
    const { data: m, error } = await (createAdminClient() as any).from('profiles').select('sees_money').eq('id', session.user.id).single()
    seesMoney = !error && !!(m as any)?.sees_money
  }
  return {
    seesMoney,
    email: session.user.email ?? null,
    id: session.user.id,
    role: (p as any).role,
    reach: reachOf(p as any),
    homeVenueSlug: (p as any).home_venue_slug ?? null,
    name: (p as any).nickname ?? (p as any).full_name ?? null,
  }
}
