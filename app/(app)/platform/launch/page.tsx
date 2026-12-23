import { redirect } from 'next/navigation'
import BackLink from '@/components/ui/BackLink'
import { loadTeamCaller } from '@/lib/team-server'
import { isPlatformAdmin } from '@/lib/club-access'
import { loadLaunchChecklist } from '@/lib/launch-checklist-server'
import { launchDate, daysToGo, allItems, isDone } from '@/lib/launch-checklist'
import { venueClock } from '@/lib/today'
import LaunchChecklist from '@/components/platform/LaunchChecklist'

export const metadata = { title: 'Launch checklist' }
export const dynamic = 'force-dynamic'

// Everything to sort before the pilot goes live, in one list. Platform admins only.
export default async function LaunchPage() {
  const caller = await loadTeamCaller()
  if (!caller) redirect('/club/login')
  if (!isPlatformAdmin(caller)) redirect('/')
  const { sections, ready } = await loadLaunchChecklist()
  if (allItems(sections).every(isDone)) redirect('/platform')
  const launch = launchDate()
  const days = daysToGo(venueClock('auckland-takapuna', Date.now()).date, launch)
  const month = new Date(launch + 'T00:00:00Z').toLocaleDateString('en-NZ', { month: 'long', timeZone: 'UTC' })
  return (
    <div className="w-full max-w-[720px]">
      <div className="mb-3"><BackLink fallback="/platform" label="Clubs and fees" /></div>
      <h1 className="text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>Launch checklist</h1>
      <p className="text-sm mt-1 mb-5" style={{ color: 'var(--text-muted)' }}>Tick each step as it&apos;s done. Steps marked Auto tick themselves when the app sees them working.</p>
      <LaunchChecklist sections={sections} ready={ready} days={days} month={month} />
    </div>
  )
}
