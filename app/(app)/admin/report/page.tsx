import { createAdminClient } from '@/lib/supabase-admin'
import { ownerClubs } from '@/lib/owner-clubs'
import { lastMonthFor, loadMonthlyReport, moneySign } from '@/lib/insights-server'
import { monthLabel, prevMonth } from '@/lib/insights'
import { getVenue } from '@/lib/venues'
import MonthlyReport from '@/components/admin/MonthlyReport'
import { syncClubs } from '@/lib/clubs-sync'

export const metadata = { title: 'Monthly report' }
export const dynamic = 'force-dynamic'

const nextMonth = (m: string) => { const d = new Date(`${m}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 7) }

export default async function ReportPage({ searchParams }: { searchParams?: { venue?: string; month?: string } }) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const admin = createAdminClient() as any
  const { clubs, slug } = await ownerClubs(admin, searchParams?.venue)
  const nowMs = Date.now()
  // The last six whole months, newest first.
  const months: string[] = []
  for (let m = lastMonthFor(slug, nowMs); months.length < 6; m = prevMonth(m)) months.push(m)
  const month = months.includes(searchParams?.month ?? '') ? searchParams!.month! : months[0]
  // Ideas come from the suggestions as they stand today, so only the latest month shows them.
  const loaded = await loadMonthlyReport(admin, slug, month, nowMs, month === months[0])
  return (
    <MonthlyReport key={`${slug}-${month}`} clubs={clubs} venueSlug={slug} clubName={getVenue(slug).name} sign={moneySign(loaded.currency)}
      months={months.map(m => ({ key: m, label: monthLabel(m) }))} report={loaded.report} ideas={loaded.ideas}
      nextMonthLabel={monthLabel(nextMonth(month))} hasCourts={loaded.hasCourts} />
  )
}
