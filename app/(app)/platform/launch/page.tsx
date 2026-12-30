import { redirect } from 'next/navigation'
import BackLink from '@/components/ui/BackLink'
import { PageHead } from '@/components/ui/PageParts'
import { checksOutsideLaunch, systemChecks } from '@/lib/system-check'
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
    <div className="w-full">
      <div className="mb-3 hidden md:block"><BackLink fallback="/platform" label="Clubs and fees" /></div>
      <PageHead title="Launch checklist" sub="Tick each step as it’s done. Some tick themselves" />
      <LaunchChecklist sections={sections} ready={ready} days={days} month={month} checks={checksOutsideLaunch(systemChecks())} />
    </div>
  )
}
