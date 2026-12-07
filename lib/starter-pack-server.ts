// Server-only: which "Your first week" steps a club has done. Ticks live in starter_pack (database 060); two steps
// also tick themselves from the club's own data: an open play game, and an offer sent.
import type { StepKey } from '@/lib/starter-pack'

export async function loadStarterState(admin: any, slug: string): Promise<{ ticked: Partial<Record<StepKey, boolean>>; auto: Partial<Record<StepKey, boolean>>; ready: boolean }> {
  const [rows, openPlay, offers] = await Promise.all([
    admin.from('starter_pack').select('step').eq('venue_slug', slug),
    admin.from('open_matches').select('id').eq('venue_slug', slug).limit(1),
    admin.from('court_offers').select('id').eq('venue_slug', slug).limit(1),
  ])
  const ticked: Partial<Record<StepKey, boolean>> = {}
  for (const r of (rows.data ?? []) as any[]) ticked[r.step as StepKey] = true
  return {
    ticked,
    auto: { 'open-play': !openPlay.error && (openPlay.data ?? []).length > 0, offer: !offers.error && (offers.data ?? []).length > 0 },
    ready: !rows.error,
  }
}
