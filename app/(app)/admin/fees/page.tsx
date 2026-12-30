import { createAdminClient } from '@/lib/supabase-admin'
import { ownerClubs } from '@/lib/owner-clubs'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { loadStatement, recentMonths } from '@/lib/fee-statement-server'
import { loadClubAccount, feeOf } from '@/lib/club-payments'
import { feeText } from '@/lib/fee-changes'
import ClubPicker from '@/components/ui/ClubPicker'
import MonthPicker from '@/components/ui/MonthPicker'
import { BigFigure, BlueCard, FigureRow, Note, PageHead, QuietLink, Rows, Section, SURFACE, blueWords } from '@/components/ui/PageParts'
import { syncClubs } from '@/lib/clubs-sync'

export const metadata = { title: 'Fee statement' }
export const dynamic = 'force-dynamic'

const monthName = (m: string) => new Intl.DateTimeFormat('en-NZ', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-15T12:00:00Z`))
const shortDay = (d: string) => new Intl.DateTimeFormat('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`))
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

  const line = (l: NonNullable<typeof s>['lines'][number]) => (
    <div key={l.ref + l.day} className="flex items-center justify-between gap-3 px-4 py-2.5" data-testid="statement-line-phone">
      <span className="min-w-0"><span className="block text-[14.5px] font-bold" style={{ color: 'var(--text-primary)' }}>{shortDay(l.day)}</span><span className="block text-[12.5px]" style={MUTED}>Payment …{l.ref}</span></span>
      <span className="text-right whitespace-nowrap"><span className="block price-figure text-[15px]" style={{ color: 'var(--text-primary)' }}>{$(l.paid)}</span><span className="block text-[12.5px]" style={MUTED}>{$(l.toClub)} to you</span></span>
    </div>
  )
  const FIRST = 6
  return (
    <div className="w-full" data-testid="fee-statement">
      <PageHead title="Fee statement" sub={<MonthPicker testId="statement-months" itemTestId="statement-month" current={month} months={months.slice(0, 6).map(m => ({ key: m, label: monthName(m), href: q(m) }))} />}
        right={<QuietLink plain href={`/api/admin/fee-statement?venue=${encodeURIComponent(slug)}&month=${month}`} testId="statement-csv">Download</QuietLink>} />
      {clubs.length > 1 && <ClubPicker choices={clubs} current={slug} hrefPrefix={`/admin/fees?month=${month}&venue=`} />}
      <div className="lg:grid lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-5 items-start">
        <div className="min-w-0">
          <BlueCard>
            <p className="text-[13.5px] font-bold" style={blueWords}>Reached your club</p>
            <BigFigure testId="statement-to-club">{$(s?.totals.toClub ?? 0)}</BigFigure>
            <p className="text-[13.5px] font-semibold mt-1.5" style={blueWords}>{s?.totals.payments ? `From ${s.totals.payments} card ${s.totals.payments === 1 ? 'payment' : 'payments'}` : `No card payments in ${monthName(month)}`}</p>
          </BlueCard>
          <Rows testId="statement-totals" className="mt-3">
            <FigureRow label="Players paid" value={$(s?.totals.paid ?? 0)} />
            <FigureRow label="PadelTech&#8217;s fee" sub={`${feeText(feeOf(account), cur === 'zar' ? 'R' : '$')} of each payment`} value={`${s?.totals.fee ? '\u2212' : ''}${$(s?.totals.fee ?? 0)}`} />
            <FigureRow label="Stripe&#8217;s card fee" value={`${s?.totals.stripeFee ? '\u2212' : ''}${$(s?.totals.stripeFee ?? 0)}`} />
          </Rows>
          <Note>If a payment is refunded in full, our fee on it is refunded too. Any change is announced at least 30 days ahead.</Note>
        </div>
        <Section title="Every payment" className="lg:mt-0">
          {!s ? <Rows><p className="p-4 text-[14px]" style={MUTED}>The statement couldn&apos;t be loaded just now.</p></Rows>
            : s.lines.length === 0 ? <Rows><p className="p-4 text-[14px]" style={MUTED}>No card payments in {monthName(month)}.</p></Rows>
            : <>
              {/* A phone gets two lines a payment; a computer has room for every column. */}
              <Rows className="sm:hidden">{s.lines.slice(0, FIRST).map(line)}{s.lines.length > FIRST && <details className="group"><summary className="list-none px-4 text-[14px] font-extrabold flex items-center group-open:hidden" style={{ minHeight: 48, color: 'var(--label-blue)' }}>See all {s.lines.length} ›</summary><div className="[&>*+*]:border-t [&>*]:border-[var(--border)]">{s.lines.slice(FIRST).map(line)}</div></details>}</Rows>
              <div className="hidden sm:block rounded-[18px] overflow-auto" style={{ ...SURFACE, maxHeight: 620 }} data-testid="statement-table" tabIndex={0} aria-label="Every payment">
                <table className="w-full text-[13.5px]" style={{ color: 'var(--text-primary)' }}>
                  <thead className="sticky top-0" style={{ background: 'var(--bg-surface)' }}><tr className="text-left text-[12.5px]" style={MUTED}>
                    <th className="px-4 py-3 font-bold">Date</th><th className="px-2 py-3 font-bold">Payment</th>
                    <th className="px-2 py-3 font-bold text-right">Paid</th><th className="px-2 py-3 font-bold text-right">PadelTech</th>
                    <th className="px-2 py-3 font-bold text-right">Stripe</th><th className="px-4 py-3 font-bold text-right">To you</th>
                  </tr></thead>
                  <tbody>{s.lines.map(l => (
                    <tr key={l.ref + l.day} style={{ borderTop: '1px solid var(--border)' }} data-testid="statement-line">
                      <td className="px-4 py-2.5 whitespace-nowrap">{shortDay(l.day)}</td><td className="px-2 py-2.5" style={MUTED}>…{l.ref}</td>
                      <td className="px-2 py-2.5 text-right">{$(l.paid)}</td><td className="px-2 py-2.5 text-right">{$(l.fee)}</td>
                      <td className="px-2 py-2.5 text-right" style={MUTED}>{l.stripeFee == null ? '–' : $(l.stripeFee)}</td><td className="px-4 py-2.5 text-right price-figure">{$(l.toClub)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </>}
        </Section>
      </div>
    </div>
  )
}
