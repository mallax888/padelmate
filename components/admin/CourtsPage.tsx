'use client'
// Courts, hours and prices: the same page for a manager and an investor. One row a court, the week as a picture, and the
// extras; a tap on any of them opens just that.
import { useState } from 'react'
import PageTitle from '@/components/ui/PageTitle'
import ClubPicker from '@/components/ui/ClubPicker'
import Glyph from '@/components/ui/Glyph'
import CourtSheet from '@/components/admin/CourtSheet'
import HoursSheet from '@/components/admin/HoursSheet'
import CoachesSettings from '@/components/admin/CoachesSettings'
import HireSettingsPanel from '@/components/hire/HireSettingsPanel'
import { SettingsDrawer } from '@/components/admin/SettingsBoard'
import { Dot } from '@/components/admin/BoardParts'
import { settingsSummary, type HireSettings } from '@/lib/hire-rules'
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import { hoursPicture } from '@/lib/hours-picture'
import { fmtClock, fmtClockRange } from '@/lib/clock'
import { fromMinutes, weekOrDefault, type WeekHours } from '@/lib/venue-hours'
import type { Coach } from '@/lib/lessons'
import type { CourtRow } from '@/lib/courts-page-server'

const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const
const BLUE = 'linear-gradient(160deg,#3a73dc,#1d3f8d)', KIND = { open: '#2f6fd6', peak: '#d4f53c', closed: 'transparent' } as const
const Head = ({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) => <div className="flex items-baseline justify-between gap-3 px-1 mb-2"><h2 className="text-[16px] font-black" style={{ color: 'var(--text-primary)' }}>{children}</h2>{right}</div>

function HoursPicture({ hours, peakPrice }: { hours: WeekHours | null; peakPrice: boolean }) {
  const pic = hoursPicture(weekOrDefault(hours), peakPrice), span = pic.to - pic.from, at = (m: number) => `${((m - pic.from) / span) * 100}%`
  const marks = [pic.from, ...[720, 1020].filter(m => m - pic.from > 150 && pic.to - m > 150), pic.to], shut = pic.rows.some(r => r.parts.some(p => p.kind === 'closed'))
  return (
    <div className="rounded-[18px] p-3.5" style={card} data-testid="hours-picture">
      {pic.rows.map(r => (
        <div key={r.label} className="flex items-center gap-2.5 mb-2" role="img" aria-label={`${r.label}: ${r.hours ? fmtClockRange(r.hours.open, r.hours.close) : 'closed'}`} data-testid="hours-row">
          <span className="w-[58px] shrink-0 text-[13px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{r.label}</span>
          <span className="relative flex-1 rounded-[7px] overflow-hidden" style={{ height: 26, background: 'color-mix(in srgb, var(--text-subtle) 28%, transparent)' }}>
            {r.parts.filter(p => p.kind !== 'closed').map(p => <span key={p.from} data-kind={p.kind} className="absolute inset-y-0" style={{ left: at(p.from), width: `${((p.to - p.from) / span) * 100}%`, background: KIND[p.kind] }} />)}
            {Array.from({ length: Math.max(0, span / 60 - 1) }, (_, i) => <span key={i} className="absolute inset-y-0" style={{ left: at(pic.from + (i + 1) * 60), width: 2, marginLeft: -1, background: 'var(--bg-surface)' }} />)}
          </span>
        </div>
      ))}
      <div className="flex gap-2.5"><span className="w-[58px] shrink-0" /><span className="relative flex-1 text-[11px] font-bold" style={{ height: 15, color: 'var(--text-muted)' }}>
        {marks.map((m, i) => <span key={m} className="absolute whitespace-nowrap" style={{ left: at(m), transform: i === 0 ? undefined : i === marks.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)' }}>{m === 720 ? 'noon' : m === 1440 ? 'midnight' : fmtClock(fromMinutes(m)).replace(':00', '')}</span>)}
      </span></div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2.5 text-[12px] font-bold" style={{ color: 'var(--text-muted)' }}>
        <span className="inline-flex items-center gap-1.5"><Dot color={KIND.open} />Open</span>
        {peakPrice && <span className="inline-flex items-center gap-1.5"><Dot color={KIND.peak} />Peak price</span>}
        {shut && <span className="inline-flex items-center gap-1.5"><Dot color="var(--text-subtle)" />Closed</span>}
      </div>
    </div>
  )
}

export default function CourtsPage({ clubs, venue, currency, hours, courts, coaches, hire, manager, here }: {
  clubs: { slug: string; name: string }[]; venue: { slug: string; name: string }; currency: CurrencyCode; hours: WeekHours | null; courts: CourtRow[]; coaches: Coach[] | null; hire: HireSettings | null; manager: boolean; /** This page's own address, for changing club. */ here: string
}) {
  const [open, setOpen] = useState<string | null>(null) // a court's id, 'new', 'hours', 'coaches' or 'hire'
  const money = (n: number) => formatPrice(n, currency).replace(/\.00$/, ''), sign = currency === 'zar' ? 'R' : '$', peakPrice = courts.some(c => c.isActive && c.peak !== null && c.peak !== c.price)
  const list = [...courts.filter(c => c.isActive), ...courts.filter(c => !c.isActive)], court = courts.find(c => c.id === open) ?? null, coachN = coaches?.filter(c => c.active).length ?? 0
  const row = 'w-full flex items-center gap-3 px-3.5 py-2.5 text-left', next = <span aria-hidden className="text-[20px] shrink-0" style={{ color: 'var(--text-subtle)' }}>›</span>
  const extra = (key: string, icon: 'people' | 'racket', title: string, sub: string, value: string, first = false) => (
    <button type="button" onClick={() => setOpen(key)} className={row} style={{ minHeight: 64, borderTop: first ? undefined : '1px solid var(--border)' }} data-testid={`courts-${key}`}>
      <span aria-hidden className="shrink-0 grid place-items-center rounded-[12px] text-white text-[18px]" style={{ width: 38, height: 38, background: BLUE }}><Glyph name={icon} /></span>
      <span className="flex-1 min-w-0"><span className="block text-[15.5px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{title}</span><span className="block text-[12.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>{sub}</span></span>
      <span className="text-[13.5px] font-bold shrink-0" style={{ color: 'var(--text-muted)' }}>{value}</span>{next}
    </button>
  )
  const hireNow = hire ? settingsSummary(hire, money) : null
  return (
    <div className="w-full" data-testid="courts-page">
      <div className="flex items-start justify-between gap-3 mb-4">
        <PageTitle className="min-w-0" sub={clubs.length > 1 ? 'Prices, hours and extras' : venue.name}>Courts</PageTitle>
        <button type="button" onClick={() => setOpen('new')} data-testid="add-court" className="btn-main btn-main-lime shrink-0 whitespace-nowrap" style={{ width: 'auto', minHeight: 44, padding: '0 16px', borderRadius: 14, fontSize: 14 }}>+ Add a court</button>
      </div>
      {clubs.length > 1 && <ClubPicker choices={clubs} current={venue.slug} hrefPrefix={`${here}?venue=`} className="mb-4 w-full lg:w-auto" />}
      <div className="grid gap-x-6 gap-y-6 lg:grid-cols-[1.15fr_1fr] lg:grid-rows-[auto_1fr] items-start">
        <section>
          <Head right={courts.length > 0 && <span className="text-[13px] font-semibold" style={{ color: 'var(--text-muted)' }}>Price an hour</span>}>Your courts</Head>
          {courts.length === 0 ? (
            <div className="rounded-[18px] px-5 py-9 text-center" style={card} data-testid="no-courts"><p className="text-[15px] font-extrabold" style={{ color: 'var(--text-primary)' }}>No courts yet</p><p className="text-[13.5px] mt-1" style={{ color: 'var(--text-muted)' }}>Add your first court and its price, and players can book it.</p></div>
          ) : (
            <div className="rounded-[18px] overflow-hidden" style={card}>
              {list.map((c, i) => (
                <button key={c.id} type="button" onClick={() => setOpen(c.id)} className={row} style={{ minHeight: 66, borderTop: i ? '1px solid var(--border)' : undefined }} data-testid="court-row" data-open={c.isActive ? 'yes' : 'no'} aria-label={`${c.name}, ${c.isActive ? (c.isIndoor ? 'indoor' : 'outdoor') : 'closed'}, ${money(c.price)} an hour${c.peak !== null ? `, ${money(c.peak)} at peak` : ''}. Change it`}>
                  <span aria-hidden className="shrink-0 grid place-items-center rounded-[12px] text-white text-[18px] font-black" style={{ width: 40, height: 40, background: BLUE, opacity: c.isActive ? 1 : 0.5 }}>{c.name.match(/\d+/)?.[0] ?? c.name.slice(0, 1).toUpperCase()}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15.5px] font-extrabold truncate" style={{ color: c.isActive ? 'var(--text-primary)' : 'var(--text-muted)' }}>{c.name}</span>
                    <span className="flex items-center gap-1.5 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{c.isActive ? <span className="min-w-0">{c.isIndoor ? 'Indoor' : 'Outdoor'} · {Math.round(c.minutes / 6) / 10} h this week{c.took !== null && c.took > 0 && `, ${money(c.took)}`}</span> : <><Dot color="#c4343a" size={8} />Closed to players</>}</span>
                  </span>
                  <span className="text-right shrink-0" style={{ opacity: c.isActive ? 1 : 0.6 }}><span className="block text-[17px] font-black leading-tight" style={{ color: 'var(--text-primary)' }}>{money(c.price)}</span><span className="block text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{c.peak !== null ? `peak ${money(c.peak)}` : 'all day'}</span></span>{next}
                </button>
              ))}
            </div>
          )}
        </section>
        <section className="lg:col-start-2 lg:row-start-1 lg:row-span-2">
          <Head right={<button type="button" onClick={() => setOpen('hours')} data-testid="change-hours" className="text-[13.5px] font-extrabold -my-3" style={{ minHeight: 44, color: 'var(--label-blue)' }}>Change ›</button>}>Opening hours</Head>
          <HoursPicture hours={hours} peakPrice={peakPrice} />
          {!hours && <p className="flex items-center gap-2 text-[13px] font-bold mt-2.5 px-1" style={{ color: 'var(--text-primary)' }} data-testid="hours-todo"><Dot color="var(--lime-text)" size={8} />To do: check these and save them</p>}
          <div className="hidden lg:block rounded-[16px] px-4 py-3.5 mt-3.5 text-white" style={{ background: 'linear-gradient(140deg,#2f6fd6,#1c418f)' }}><p className="text-[15px] font-black">When is peak?</p><p className="text-[13px] mt-0.5 leading-snug" style={{ color: '#dbe7fb' }}>5 to 9 pm on weekdays, and all weekend. A court with no peak price costs the same all day.</p></div>
        </section>
        {(coaches || hire) && <section>
          <Head>Extras</Head>
          <div className="rounded-[18px] overflow-hidden" style={card}>
            {coaches && extra('coaches', 'people', 'Coaches and lessons', 'Players book lessons with them', coaches.length === 0 ? 'Add' : `${coachN} ${coachN === 1 ? 'coach' : 'coaches'}`, true)}
            {hireNow && extra('hire', 'racket', 'Racket and ball hire', hireNow.value === 'Off' ? 'Players can add them after booking' : hireNow.sub, hireNow.value, !coaches)}
          </div>
        </section>}
      </div>

      {open === 'new' && <CourtSheet court={null} courts={courts} venueSlug={venue.slug} sign={sign} manager={manager} onClose={() => setOpen(null)} />}
      {court && <CourtSheet key={court.id} court={court} courts={courts} venueSlug={venue.slug} sign={sign} manager={manager} onClose={() => setOpen(null)} />}
      {open === 'hours' && <HoursSheet venueSlug={venue.slug} hours={hours} onClose={() => setOpen(null)} />}
      {open === 'coaches' && coaches && <SettingsDrawer title="Coaches" onClose={() => setOpen(null)}><CoachesSettings venueSlug={venue.slug} coaches={coaches} currency={currency} /></SettingsDrawer>}
      {open === 'hire' && hire && <SettingsDrawer title="Racket and ball hire" onClose={() => setOpen(null)}><HireSettingsPanel venueSlug={venue.slug} settings={hire} currency={currency} /></SettingsDrawer>}
    </div>
  )
}
