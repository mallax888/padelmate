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
import { launchChecklistOpen } from '@/lib/launch-checklist-server'

export const metadata = { title: 'Clubs and fees' }
export const dynamic = 'force-dynamic'

// For the person who runs PadelTech itself: new clubs waiting to be approved.
export default async function PlatformPage() {
  const caller = await loadTeamCaller()
  if (!caller) redirect('/club/login')
  if (!isPlatformAdmin(caller)) redirect('/')
  const launchOpen = await launchChecklistOpen()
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

  return (
    <div className="w-full">
      <h1 className="text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>Clubs and fees</h1>
      <p className="text-sm mt-1 mb-6" style={{ color: 'var(--text-muted)' }}>Live clubs can be booked. Coming soon clubs show to players with &ldquo;Tell me when it opens&rdquo;. Off clubs are hidden.</p>
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6 items-start">
        <ClubsLive clubs={liveClubs} ready={!liveError} soonReady={!soonProbe.error} />
        <div className="flex flex-col gap-4">
          <Link href="/platform/numbers" data-testid="numbers-link" className="rounded-[20px] p-4 flex items-center justify-between gap-3" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
            <span><span className="block text-[11.5px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>For investors</span><span className="block text-[15px] font-extrabold" style={{ color: 'var(--text-primary)' }}>PadelTech numbers</span></span>
            <span className="text-[13px] font-extrabold" style={{ color: 'var(--lime-text)' }}>Open ›</span>
          </Link>
          {launchOpen && <Link href="/platform/launch" data-testid="launch-link" className="rounded-[20px] p-4 flex items-center justify-between gap-3" style={{ background: 'linear-gradient(135deg,#1e3a8a,#2563eb)', color: '#fff', boxShadow: 'var(--shadow-float)' }}>
            <span><span className="block text-[11.5px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'rgba(255,255,255,.75)' }}>Launch</span><span className="block text-[15px] font-extrabold">Launch checklist</span></span>
            <span className="text-[13px] font-extrabold" style={{ color: 'var(--lime)' }}>Open ›</span>
          </Link>}
          <SystemCheck checks={systemChecks()} />
          {error ? <p className="text-sm" style={{ color: 'var(--text-muted)' }}>Club requests aren&apos;t switched on yet: the database change 033 has not been run.</p> : <ClubRequests requests={requests} venues={venues} />}
          <div className="rounded-[20px] p-5" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
            <div className="text-[11.5px] font-extrabold uppercase mb-1.5" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>When you switch a club off</div>
            <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>Players can&apos;t find or book it and its club link stops working. Bookings already made stay as they are, and its own team can still use the club dashboard.</p>
            <div className="text-[11.5px] font-extrabold uppercase mt-4 mb-1.5" style={{ letterSpacing: '0.14em', color: 'var(--busy-amber)' }}>When a coming-soon club goes live</div>
            <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>Everyone waiting gets an email and an app alert that it&apos;s open. The number waiting is a good one to show a club you&apos;re signing up.</p>
          </div>
        </div>
      </div>
      <div className="mt-8"><ClubFees clubs={fees} canChange={canChangeFees(caller.email)} historyReady={historyReady} myEmail={caller.email} namesSet={!!(process.env.PLATFORM_ADMIN_EMAILS ?? '').trim()} /></div>
    </div>
  )
}
