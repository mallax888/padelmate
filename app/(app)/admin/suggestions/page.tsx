import { createAdminClient } from '@/lib/supabase-admin'
import { ownerClubs } from '@/lib/owner-clubs'
import { loadSuggestions, moneySign } from '@/lib/insights-server'
import { getVenue } from '@/lib/venues'
import Suggestions from '@/components/admin/Suggestions'
import { syncClubs } from '@/lib/clubs-sync'

export const metadata = { title: 'Suggestions' }
export const dynamic = 'force-dynamic'

export default async function SuggestionsPage({ searchParams }: { searchParams?: { venue?: string } }) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const admin = createAdminClient() as any
  const { clubs, slug } = await ownerClubs(admin, searchParams?.venue)
  const loaded = await loadSuggestions(admin, slug, Date.now())
  return (
    <Suggestions key={slug} clubs={clubs} venueSlug={slug} clubName={getVenue(slug).name} ready={loaded.ready} enough={loaded.enough}
      suggestions={loaded.suggestions} tests={loaded.tests} testsGain={loaded.testsGain} sign={moneySign(loaded.currency)} />
  )
}
