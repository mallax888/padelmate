import { clockState } from '@/lib/game-reminder'
import { createAdminClient } from '@/lib/supabase-admin'
import { buildChecklist, allItems, isDone, type Facts, type Section, type Tick } from '@/lib/launch-checklist'

// Loads the launch checklist: the hand ticks (database 077) plus live facts about the clubs. ready = false when the
// database change has not been run yet (the auto steps still show; ticking is refused with a clear message).
export async function loadLaunchChecklist(): Promise<{ sections: Section[]; ready: boolean }> {
  const admin = createAdminClient() as any
  const [ticksRes, liveRes, stripeRes, teamRes, courtRes, clockRes] = await Promise.all([
    admin.from('launch_checklist').select('key, done, done_by_name, done_at'),
    admin.from('venue_settings').select('venue_slug').eq('is_live', true),
    admin.from('club_stripe_accounts').select('venue_slug, charges_enabled'),
    admin.from('profiles').select('managed_venue_slug').in('role', ['staff', 'admin']).not('managed_venue_slug', 'is', null),
    admin.from('courts').select('venue_slug').eq('is_active', true),
    admin.from('timer_runs').select('last_at').eq('job', 'booking-reminders').maybeSingle(), // database 088
  ])
  const ticks: Record<string, Tick> = {}
  for (const r of (ticksRes.data ?? []) as any[]) ticks[r.key] = { done: !!r.done, by: r.done_by_name ?? null, at: r.done_at ?? null }
  const uniq = (rows: any[] | null, col: string) => Array.from(new Set(((rows ?? []) as any[]).map(r => r[col]).filter(Boolean))) as string[]
  const facts: Facts = {
    liveClubs: uniq(liveRes.data, 'venue_slug'),
    stripeReady: uniq(((stripeRes.data ?? []) as any[]).filter(r => r.charges_enabled), 'venue_slug'),
    teamClubs: uniq(teamRes.data, 'managed_venue_slug'),
    pricedClubs: uniq(courtRes.data, 'venue_slug'),
    clock: clockState(clockRes.data?.last_at ? Date.parse(clockRes.data.last_at) : null, Date.now()),
  }
  return { sections: buildChecklist(process.env, facts, ticks), ready: !ticksRes.error }
}

// Once every step is done the checklist has done its job: its card and menu item go away by themselves.
export async function launchChecklistOpen(): Promise<boolean> {
  const { sections } = await loadLaunchChecklist()
  return !allItems(sections).every(isDone)
}
