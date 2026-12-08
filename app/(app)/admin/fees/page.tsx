import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase-admin'
import { ownerClubs } from '@/lib/owner-clubs'
import { getVenue } from '@/lib/venues'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { loadStatement, recentMonths } from '@/lib/fee-statement-server'
import { loadClubAccount, feeOf } from '@/lib/club-payments'
import { feeText } from '@/lib/fee-changes'
import ClubPicker from '@/components/ui/ClubPicker'
import SidePanelLayout, { PanelCard, PanelRow } from '@/components/ui/SidePanelLayout'
import { syncClubs } from '@/lib/clubs-sync'

export const metadata = { title: 'Fee statement' }
export const dynamic = 'force-dynamic'

const monthName = (m: string) => new Intl.DateTimeFormat('en-NZ', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-15T12:00:00Z`))
const CARD = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const
const MUTED = { color: 'var(--text-muted)' } as const

// A club's monthly fee statement: every card payment, PadelTech's fee, Stripe's card fee and what reached the club.
export default async function FeesPage({ searchParams }: { searchParams?: { venue?: string; month?: string } }) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const admin = createAdminClient() as any
  const { clubs, slug } = await ownerClubs(admin, searchParams?.venue)
  const months = recentMonths(slug, Date.now())
  const month = months.includes(searchParams?.month ?? '') ? searchParams!.month! : months[0]
  const [s, account] = await Promise.all([loadStatement(admin, slug, month), loadClubAccount(admin, slug)])
  const cur = currencyForVenueSlug(slug)
  const $ = (c: number) => formatPrice(c / 100, cur)
  const q = (m: string) => `/admin/fees?venue=${encodeURIComponent(slug)}&month=${m}`

  return (
    <div className="w-full" data-testid="fee-statement">
      <h1 className="text-2xl font-semibold">Fee statement</h1>
      <p className="text-sm mt-1 mb-4" style={MUTED}>Every card payment to {getVenue(slug).name}, what PadelTech took, and what reached you.</p>
      {clubs.length > 1 && <ClubPicker choices={clubs} current={slug} hrefPrefix={`/admin/fees?month=${month}&venue=`} />}
      <div className="flex gap-2 flex-wrap mb-4" data-testid="statement-months">
        {months.slice(0, 6).map(m => (
          <Link key={m} href={q(m)} aria-current={m === month ? 'true' : undefined} className="rounded-full px-3.5 py-1.5 text-[13px] font-extrabold"
            style={m === month ? { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)' } : { background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>{monthName(m)}</Link>
        ))}
      </div>
      <SidePanelLayout anchor="[data-testid=statement-table]" panel={<>
        <PanelCard title={monthName(month)} testId="statement-totals">
          <PanelRow label="Payments" value={s?.totals.payments ?? 0} />
          <PanelRow label="Players paid" value={$(s?.totals.paid ?? 0)} />
          <PanelRow label="PadelTech fee" value={$(s?.totals.fee ?? 0)} />
          <PanelRow label="Stripe card fees" value={$(s?.totals.stripeFee ?? 0)} />
          <div className="pt-2.5 mt-1 flex justify-between items-baseline" style={{ borderTop: '1px solid var(--border)' }}>
            <span className="text-[14px] font-bold" style={MUTED}>To your club</span>
            <span className="text-[22px] font-black" data-testid="statement-to-club" style={{ color: 'var(--text-primary)' }}>{$(s?.totals.toClub ?? 0)}</span>
          </div>
          <a href={`/api/admin/fee-statement?venue=${encodeURIComponent(slug)}&month=${month}`} data-testid="statement-csv" className="btn-main btn-main-quiet mt-1" style={{ minHeight: 44 }}>Download spreadsheet (CSV)</a>
        </PanelCard>
        <PanelCard title="Your fee">
          <p className="text-[13.5px] leading-relaxed" style={MUTED}>PadelTech&apos;s fee is {feeText(feeOf(account), cur === 'zar' ? 'R' : '$')} of each card payment. If a payment is refunded in full, our fee on it is refunded too. Any change is announced at least 30 days ahead.</p>
        </PanelCard>
      </>}>
        <div className="rounded-[20px] overflow-x-auto" style={CARD} data-testid="statement-table" data-panel-end>
          {!s ? <p className="p-5 text-sm" style={MUTED}>The statement couldn&apos;t be loaded just now.</p>
            : s.lines.length === 0 ? <p className="p-5 text-sm" style={MUTED}>No card payments in {monthName(month)}.</p>
            : (
              <table className="w-full text-[13.5px]" style={{ color: 'var(--text-primary)' }}>
                <thead><tr className="text-left text-[11px] uppercase" style={{ ...MUTED, letterSpacing: '0.08em' }}>
                  <th className="px-4 py-3 font-extrabold">Date</th><th className="px-2 py-3 font-extrabold">Payment</th>
                  <th className="px-2 py-3 font-extrabold text-right">Paid</th><th className="px-2 py-3 font-extrabold text-right">PadelTech</th>
                  <th className="px-2 py-3 font-extrabold text-right">Stripe</th><th className="px-4 py-3 font-extrabold text-right">To you</th>
                </tr></thead>
                <tbody>{s.lines.map(l => (
                  <tr key={l.ref + l.day} style={{ borderTop: '1px solid var(--border)' }} data-testid="statement-line">
                    <td className="px-4 py-2.5 whitespace-nowrap">{l.day}</td><td className="px-2 py-2.5" style={MUTED}>…{l.ref}</td>
                    <td className="px-2 py-2.5 text-right">{$(l.paid)}</td><td className="px-2 py-2.5 text-right">{$(l.fee)}</td>
                    <td className="px-2 py-2.5 text-right" style={MUTED}>{l.stripeFee == null ? '–' : $(l.stripeFee)}</td><td className="px-4 py-2.5 text-right font-bold">{$(l.toClub)}</td>
                  </tr>
                ))}</tbody>
              </table>
            )}
        </div>
      </SidePanelLayout>
    </div>
  )
}
