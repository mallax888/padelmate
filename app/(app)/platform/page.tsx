import Link from 'next/link'
import SystemCheck from '@/components/platform/SystemCheck'
import { systemChecks } from '@/lib/system-check'
import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { isPlatformAdmin } from '@/lib/club-access'
import { VENUES } from '@/lib/venues'
import ClubRequests, { type ClubRequest } from '@/components/platform/ClubRequests'
import ClubFees, { type ClubFee } from '@/components/platform/ClubFees'
import ClubsLive, { type LiveClub } from '@/components/platform/ClubsLive'
import { clubStates } from '@/lib/live-clubs'
import { waitingCounts } from '@/lib/club-waitlist'
import { connectState } from '@/lib/connect-rules'
import { getVenue } from '@/lib/venues'
import { applyDueFeeChanges, loadFeeHistory } from '@/lib/fee-changes-server'
import { canChangeFees } from '@/lib/fee-changes'
import { venueClock } from '@/lib/today'
import { syncClubs } from '@/lib/clubs-sync'
import { loadLaunchChecklist } from '@/lib/launch-checklist-server'
import { allItems, daysToGo, isDone, launchDate } from '@/lib/launch-checklist'
import { FigureRow, LinkRow, Note, PageHead, Rows, Section, SURFACE, blueWords } from '@/components/ui/PageParts'

export const metadata = { title: 'Clubs and fees' }
export const dynamic = 'force-dynamic'

// For the person who runs PadelTech itself: new clubs waiting to be approved.
export default async function PlatformPage() {
  const caller = await loadTeamCaller()
  if (!caller) redirect('/club/login')
  if (!isPlatformAdmin(caller)) redirect('/')
  const checklist = await loadLaunchChecklist()
  await syncClubs({ force: true }) // the latest club list: approving checks whether a club is already on it

  const { data, error } = await (createAdminClient() as any).from('club_requests').select('*').order('created_at', { ascending: false }).limit(100)
  const requests: ClubRequest[] = (data ?? []).map((r: any) => ({
    id: r.id, clubName: r.club_name, country: r.country, city: r.city, address: r.address, courts: r.courts, phone: r.phone,
    contactName: r.contact_name, email: r.email, status: r.status, venueSlug: r.venue_slug, createdAt: r.created_at,
    existing: !!r.requested_by, copyFrom: r.copy_from ? (VENUES.find(v => v.slug === r.copy_from)?.name ?? r.copy_from) : null,
    // The club the form named, if it is already in the list; otherwise a new club made from the request.
    suggestedSlug: VENUES.find(v => v.name.toLowerCase() === String(r.club_name).trim().toLowerCase())?.slug ?? 'new',
  }))
  // Any scheduled fee change whose day has come starts now, so the fees below are the ones in force.
  await applyDueFeeChanges(createAdminClient() as any, null)
  const { data: acctRows } = await (createAdminClient() as any).from('club_stripe_accounts').select('*').order('created_at')
  const histories = await Promise.all(((acctRows ?? []) as any[]).map(a => loadFeeHistory(createAdminClient() as any, a.venue_slug)))
  const historyReady = histories.every(h => h !== null)
  const fees: ClubFee[] = (acctRows ?? []).map((a: any, i: number) => ({
    venueSlug: a.venue_slug, name: getVenue(a.venue_slug).name, state: connectState(a),
    percent: Number(a.fee_percent), fixed: Number(a.fee_fixed), today: venueClock(a.venue_slug, Date.now()).date,
    history: histories[i] ?? [], waiting: (histories[i] ?? []).find(h => !h.appliedAt && !h.cancelledAt) ?? null,
  }))
  const venues = VENUES.map(v => ({ slug: v.slug, name: v.name })).sort((a, b) => a.name.localeCompare(b.name))
  // Clubs on PadelTech: each club's switch, courts and card payments, for the on/off list.
  const admin = createAdminClient() as any
  const [{ data: liveRows, error: liveError }, { data: courtRows }, states, waiting, soonProbe] = await Promise.all([
    admin.from('venue_settings').select('venue_slug, is_live'),
    admin.from('courts').select('venue_slug').eq('is_active', true),
    clubStates(),
    waitingCounts(admin),
    admin.from('venue_settings').select('coming_soon').limit(1),
  ])
  const courtCount = new Map<string, number>()
  for (const c of (courtRows ?? []) as any[]) courtCount.set(c.venue_slug, (courtCount.get(c.venue_slug) ?? 0) + 1)
  const STRIPE_WORDS: Record<string, string> = { ready: 'Stripe connected', checking: 'Stripe checking', needs_info: 'Stripe needs details' }
  const stripeOf = new Map(fees.map(f => [f.venueSlug, STRIPE_WORDS[f.state] ?? null]))
  const liveClubs: LiveClub[] = VENUES.map(v => ({
    slug: v.slug, name: v.name, courts: courtCount.get(v.slug) ?? 0, stripe: stripeOf.get(v.slug) ?? null,
    state: states[v.slug] ?? 'off', waiting: waiting[v.slug] ?? 0,
  }))
  void liveRows

  const n = (st: string) => liveClubs.filter(c => c.state === st).length, waitingRequests = requests.filter(r => r.status === 'pending').length
  const steps = allItems(checklist.sections), launchOpen = !steps.every(isDone), days = daysToGo(venueClock('auckland-takapuna', Date.now()).date, launchDate())
  return (
    <div className="w-full">
      <PageHead title="Clubs and fees" sub={`${n('live')} live · ${n('soon')} coming soon · ${n('off')} off`} />
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-5 items-start">
        <div className="min-w-0 lg:order-2">
          {launchOpen && <Link href="/platform/launch" data-testid="launch-link" className="mb-3 rounded-[18px] px-4 flex items-center justify-between gap-3 text-white" style={{ minHeight: 68, background: 'linear-gradient(150deg, #2f6fd6, #1c418f)', boxShadow: 'var(--shadow-float)' }}>
            <span><span className="block text-[15.5px] font-black">Launch checklist</span><span className="block text-[13px] font-semibold mt-0.5" style={blueWords}>{steps.filter(isDone).length} of {steps.length} done{days > 0 ? ` · ${days} ${days === 1 ? 'day' : 'days'} to go` : ''}</span></span>
            <span className="text-[14px] font-extrabold" style={{ color: '#d4f53c' }}>Open ›</span>
          </Link>}
          <Rows>
            <LinkRow testId="numbers-link" href="/platform/numbers" title="PadelTech numbers" sub="For investors" />
            {!error && waitingRequests === 0 && <FigureRow testId="none-waiting" label="Club sign-up requests" value={<span className="font-bold text-[13.5px]" style={{ color: 'var(--text-muted)', fontFamily: 'inherit', letterSpacing: 0 }}>None waiting</span>} />}
          </Rows>
          {error ? <Note>Club requests aren&apos;t switched on yet: the database change 033 has not been run.</Note> : requests.length > 0 && <div className="mt-5"><ClubRequests requests={requests} venues={venues} /></div>}
          {!launchOpen && <Section title="System check" testId="system-check"><div className="rounded-[18px] px-4" style={SURFACE}><SystemCheck checks={systemChecks()} /></div></Section>}
        </div>
        <ClubsLive clubs={liveClubs} ready={!liveError} soonReady={!soonProbe.error} />
      </div>
      <ClubFees clubs={fees} canChange={canChangeFees(caller.email)} historyReady={historyReady} myEmail={caller.email} namesSet={!!(process.env.PLATFORM_ADMIN_EMAILS ?? '').trim()} />
    </div>
  )
}
