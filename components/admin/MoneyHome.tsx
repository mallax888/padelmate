import Link from 'next/link'
import ClubPicker from '@/components/ui/ClubPicker'
import ViewSwitch from '@/components/ui/ViewSwitch'
import type { CurrencyCode } from '@/lib/currency'
import type { MoneyHome as Home } from '@/lib/money-home'
import { monthName } from '@/lib/money-home'
import type { ViewMode } from '@/lib/view-mode'

// Owner mode's home: one question, answered first. Everything else is one tap away.
const CARD = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const
const MUTED = { color: 'var(--text-muted)' } as const
const display = { fontFamily: 'var(--font-display), Manrope, sans-serif', letterSpacing: '-0.02em' } as const

export default function MoneyHome({ clubs, venueSlug, clubName, currency, home: h, owed, idea, mode, modes }: {
  clubs: { slug: string; name: string }[]; venueSlug: string; clubName: string; currency: CurrencyCode; home: Home
  owed: { count: number; total: number }; idea: { title: string; sub: string } | null; mode: ViewMode; modes: ViewMode[]
}) {
  const sign = currency === 'zar' ? 'R' : '$'
  const money = (n: number) => `${n < 0 ? '−' : ''}${sign}${Math.abs(Math.round(n)).toLocaleString('en-NZ')}`
  const signed = (n: number) => `${n >= 0 ? '+' : '−'}${sign}${Math.abs(Math.round(n)).toLocaleString('en-NZ')}`
  const q = `venue=${encodeURIComponent(venueSlug)}`
  const month = monthName(h.monthKey)
  const outPct = h.money.total > 0 ? Math.min(100, Math.round(h.costsSoFar / h.money.total * 100)) : (h.costsSoFar > 0 ? 100 : 0)
  const inPct = h.costsSoFar > h.money.total && h.costsSoFar > 0 ? Math.round(h.money.total / h.costsSoFar * 100) : 100
  const vs = h.diff === null || !h.prev ? null
    : Math.round(h.diff) === 0 ? `Same as this time in ${h.prev.label}`
    : `${money(Math.abs(h.diff))} ${h.diff > 0 ? 'more' : 'less'} than this time in ${h.prev.label}`
  const sources: [string, number][] = ([['Court bookings', h.money.courts], ['Lessons', h.money.lessons], ['Gift cards sold', h.money.gifts]] as [string, number][]).filter(([, v]) => v > 0)

  return (
    <div className="w-full max-w-[980px] mx-auto" data-testid="money-home">
      {modes.length > 1 && <div className="md:hidden mb-4"><ViewSwitch mode={mode} modes={modes} variant="segment" /></div>}
      <div className="flex items-baseline justify-between gap-3 mb-1">
        <h1 className="text-[26px] font-extrabold" style={{ ...display, color: 'var(--text-primary)' }}>Your money</h1>
        <span className="text-[13px] font-bold shrink-0" style={MUTED}>{month} so far</span>
      </div>
      {clubs.length > 1 ? <ClubPicker choices={clubs} current={venueSlug} hrefPrefix="/admin/money?venue=" /> : <p className="text-[13px] font-bold mb-4" style={MUTED}>{clubName}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* The answer */}
        <section className="lg:col-span-2 rounded-[22px] p-6" style={CARD} data-testid="money-answer" data-answer={h.answer}>
          <div className="text-[14px] font-bold" style={MUTED}>Is the club making money?</div>
          {h.answer === 'set-costs' ? (
            <>
              <div className="text-[30px] font-black mt-2" style={{ ...display, color: 'var(--text-primary)' }}>{money(h.money.total)} <span className="text-[16px] font-bold" style={MUTED}>in so far</span></div>
              <p className="text-[14px] mt-2" style={{ color: 'var(--text-primary)' }}>Tell us roughly what the club costs to run each month (rent, power, staff) and we&apos;ll answer this for you every day.</p>
              <Link href={`/admin/setup?${q}#running-costs`} data-testid="money-set-costs" className="btn-main mt-4 sm:w-auto sm:px-8">Add your running costs</Link>
            </>
          ) : (
            <>
              <div className="flex items-center flex-wrap gap-x-4 gap-y-1 mt-2">
                <span className="inline-flex items-center gap-2.5">
                  <span aria-hidden className="inline-flex items-center justify-center rounded-full shrink-0"
                    style={{ width: 38, height: 38, background: h.answer === 'yes' ? 'var(--brand-primary)' : 'var(--amber-muted)', color: h.answer === 'yes' ? 'var(--brand-primary-on)' : 'var(--busy-amber)' }}>
                    {h.answer === 'yes'
                      ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>
                      : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M12 7v6M12 17h.01" /></svg>}
                  </span>
                  <span className="text-[30px] font-black" style={{ ...display, color: 'var(--text-primary)' }}>{h.answer === 'yes' ? 'Yes' : 'Not yet'}</span>
                </span>
                <span className="text-[44px] font-black leading-none" data-testid="money-left" style={{ ...display, color: h.answer === 'yes' ? 'var(--brand-primary-text)' : 'var(--busy-amber)' }}>{signed(h.left!)}</span>
              </div>
              <p className="text-[14px] mt-2" style={{ color: 'var(--text-primary)' }}>
                {h.answer === 'yes' ? 'left over this month, after your running costs' : `short of your running costs so far. About ${money(h.perDayToCover ?? 0)} a day for the rest of ${month} covers it.`}
              </p>
            </>
          )}
          {vs && <div className="inline-flex mt-3 rounded-full px-3 py-1.5 text-[13px] font-bold" data-testid="money-vs" style={{ background: 'var(--bg-raised)', color: 'var(--text-primary)' }}>{vs}</div>}
        </section>

        {/* Owed */}
        <Link href={`/admin?tab=analytics&${q}#unpaid-shares`} className="rounded-[22px] p-6 flex flex-col gap-1" style={CARD} data-testid="money-owed">
          <span className="text-[14px] font-bold" style={MUTED}>Still owed to you</span>
          <span className="text-[34px] font-black" style={{ ...display, color: owed.total > 0 ? 'var(--busy-amber)' : 'var(--text-primary)' }}>{money(owed.total)}</span>
          <span className="text-[13px] font-bold" style={MUTED}>{owed.count === 0 ? 'Nobody owes a share' : `${owed.count} unpaid ${owed.count === 1 ? 'share' : 'shares'} · Remind`}</span>
        </Link>

        {/* In and out */}
        <section className="rounded-[22px] p-6 flex flex-col gap-3 lg:col-span-2" style={CARD} data-testid="money-in-out">
          <div className="flex justify-between items-baseline"><span className="text-[15px] font-extrabold" style={{ color: 'var(--text-primary)' }}>Money in</span><span className="text-[17px] font-black" data-testid="money-in" style={{ color: 'var(--text-primary)' }}>{money(h.money.total)}</span></div>
          <div className="h-2.5 rounded-full overflow-hidden" style={{ background: 'var(--bg-raised)' }}><div className="h-full rounded-full" style={{ width: `${inPct}%`, background: 'var(--brand-primary)' }} /></div>
          {h.costsMonthly !== null && (
            <>
              <div className="flex justify-between items-baseline"><span className="text-[15px] font-extrabold" style={{ color: 'var(--text-primary)' }}>Money out</span><span className="text-[17px] font-black" data-testid="money-out" style={{ color: 'var(--text-primary)' }}>{money(h.costsSoFar)}</span></div>
              <div className="h-2.5 rounded-full overflow-hidden" style={{ background: 'var(--bg-raised)' }}><div className="h-full rounded-full" style={{ width: `${outPct}%`, background: 'var(--text-subtle)' }} /></div>
              <span className="text-[12px]" style={MUTED}>Your {money(h.costsMonthly)} a month running costs, counted up to today · <Link href={`/admin/setup?${q}#running-costs`} className="underline">change</Link></span>
            </>
          )}
        </section>

        <section className="rounded-[22px] p-6 flex flex-col gap-2.5" style={CARD} data-testid="money-sources">
          <span className="text-[15px] font-extrabold" style={{ color: 'var(--text-primary)' }}>Where it comes from</span>
          {sources.length === 0 && <span className="text-[13px]" style={MUTED}>Nothing paid yet this month.</span>}
          {sources.map(([label, v]) => (
            <div key={label} className="flex justify-between text-[14px]"><span style={MUTED}>{label}</span><span className="font-bold" style={{ color: 'var(--text-primary)' }}>{money(v)}</span></div>
          ))}
        </section>
      </div>

      {idea && (
        <Link href={`/admin/suggestions?${q}`} className="mt-4 rounded-[18px] px-5 py-4 flex items-center justify-between gap-4" data-testid="money-idea"
          style={{ background: 'linear-gradient(160deg,#2c5fc4,#1d3f8d)', color: '#ffffff' }}>
          <span className="min-w-0"><b>One idea:</b> {idea.title}</span>
          <span className="text-[13px] font-extrabold shrink-0" style={{ color: '#dbe7ff' }}>See suggestions</span>
        </Link>
      )}

      <div className="mt-4 flex flex-wrap gap-2.5">
        <Link href={`/admin?tab=reports&${q}`} className="btn-main btn-main-quiet sm:w-auto sm:px-6">Full report</Link>
        <Link href={`/admin/report?${q}`} className="btn-main btn-main-quiet sm:w-auto sm:px-6">Monthly report</Link>
      </div>
    </div>
  )
}
