'use client'

import { fmtClock } from '@/lib/clock'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import MembershipPlans from '@/components/admin/MembershipPlans'
import BookingLinkCard from '@/components/admin/BookingLinkCard'
import type { LinkSummary } from '@/lib/club-link'
import ClubPayouts from '@/components/admin/ClubPayouts'
import BriefingSettings from '@/components/admin/BriefingSettings'
import CoachesSettings from '@/components/admin/CoachesSettings'
import type { Coach } from '@/lib/lessons'
import CancellationSettings from '@/components/admin/CancellationSettings'
import RunningCostsSettings from '@/components/admin/RunningCostsSettings'
import type { RunningCosts } from '@/lib/running-costs'
import type { CancellationRule } from '@/lib/cancellation-rules'
import type { BriefingSettings as BriefingSettingsValue } from '@/lib/briefing'
import type { Plan } from '@/lib/plan-rules'
import type { PlanStats } from '@/lib/club-plans'
import ClubPicker from '@/components/ui/ClubPicker'
import { DAY_KEYS, DAY_NAMES, TIME_CHOICES, defaultWeek, describeWeek, fromMinutes, toMinutes, type DayKey, type WeekHours } from '@/lib/venue-hours'

const display = { fontFamily: 'var(--font-display), Manrope, sans-serif' } as const
const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const
const sectionLabel = { letterSpacing: '0.14em', color: 'var(--label-blue)' } as const

export type SetupClub = { slug: string; name: string; region: string; status: 'new' | 'ready' | 'live' }
type CourtRow = { id: string; name: string; type: string; pricePerHour: number; pricePerHourPeak: number | null }
type Listed = { name: string; type: string; isIndoor: boolean }
type Step = 'home' | 'hours' | 'courts' | 'live'

const STATUS_TEXT: Record<SetupClub['status'], string> = { new: 'New', ready: 'Not open', live: 'Open' }

async function post(url: string, body: object): Promise<string | null> {
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const data = await res.json().catch(() => ({}))
    return res.ok ? null : (data.error ?? 'Could not save.')
  } catch {
    return 'Could not save. Check your connection and try again.'
  }
}

function Progress({ done }: { done: number }) {
  return (
    <div className="flex gap-1.5 mt-4" aria-hidden>
      {[1, 2, 3].map(i => <i key={i} style={{ flex: 1, height: 4, borderRadius: 4, background: i <= done ? 'var(--brand-primary)' : 'var(--bg-raised)' }} />)}
    </div>
  )
}

const Primary = ({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) => (
  <button type="button" onClick={onClick} disabled={disabled}
    className="btn-main mt-4">{children}</button>
)
const Ghost = ({ children, onClick }: { children: React.ReactNode; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="btn-main btn-main-quiet mt-4">{children}</button>
)

function Switch({ on, onClick, label, disabled }: { on: boolean; onClick: () => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onClick} disabled={disabled}
      className="shrink-0 relative rounded-full disabled:opacity-60"
      style={{ width: 46, height: 26, background: on ? 'var(--today-block-bg)' : 'var(--bg-raised)', border: on ? 'none' : '1px solid var(--border)', boxShadow: on ? 'var(--today-block-shadow)' : 'none' }}>
      <span style={{ position: 'absolute', top: 3, left: on ? 23 : 3, width: 20, height: 20, borderRadius: '50%', background: on ? 'var(--today-block-fg)' : 'var(--text-subtle)', transition: 'left 120ms' }} />
    </button>
  )
}

export default function ClubSetup({ clubs, venue, listed, currency, hours: savedHours, isOpen, courts, regulars, memberships = null, bookingLink = null, stripeReturn = null, cancellation = null, runningCosts = null, briefing = null, giftCards = null, coaches = null }: {
  clubs: SetupClub[]
  venue: { slug: string; name: string; address: string; region: string }
  listed: Listed[]
  currency: CurrencyCode
  hours: WeekHours | null
  isOpen: boolean
  courts: CourtRow[]
  // This club's rules for weekly regulars. Null when the regulars database change hasn't been run.
  regulars: { enabled: boolean; peakCap: number | null } | null
  // This club's membership plans and figures. Null when the club plans database change hasn't been run.
  memberships?: { plans: Plan[]; stats: PlanStats; examplePrice: number | null } | null
  bookingLink?: { origin: string; summary: LinkSummary | null } | null
  // Set when the owner has just come back from Stripe's form.
  stripeReturn?: 'return' | 'refresh' | null
  // This club's morning briefing settings. Null when the 035 database change hasn't been run.
  briefing?: BriefingSettingsValue | null
  // Whether this club sells gift cards. Null before database change 054 (the card is hidden).
  giftCards?: boolean | null
  // This club's coaches (Lessons). Null before database change 055 (the card is hidden).
  coaches?: Coach[] | null
  // This club's cancellation rule. Null when the 037 database change hasn't been run.
  cancellation?: CancellationRule | null
  // This club's running costs (for the breakeven line on Reports). Null when the 042 database change hasn't been run.
  runningCosts?: RunningCosts | null
  // Where this club is on the map for "clubs near me". Null when the 031 database change hasn't been run.
}) {
  const router = useRouter()
  const [step, setStep] = useState<Step>(stripeReturn ? 'live' : 'home')
  const [busy, setBusy] = useState(false)
  const [capText, setCapText] = useState(regulars?.peakCap != null ? String(regulars.peakCap) : '')
  const [week, setWeek] = useState<WeekHours>(savedHours ?? defaultWeek())
  const [price, setPrice] = useState(courts[0] ? String(courts[0].pricePerHour) : '')
  const [peak, setPeak] = useState(courts[0]?.pricePerHourPeak != null ? String(courts[0].pricePerHourPeak) : '')

  const hoursDone = savedHours !== null
  const courtsDone = courts.length > 0
  const liveDone = courtsDone && isOpen
  const doneCount = 1 + (hoursDone ? 1 : 0) + (courtsDone ? 1 : 0) + (liveDone ? 1 : 0)
  const symbol = formatPrice(0, currency).replace(/[0-9.,\s ]/g, '')
  const have = new Set(courts.map(c => c.name.toLowerCase()))
  const toAdd = listed.filter(c => !have.has(c.name.toLowerCase()))

  const run = async (url: string, body: object, ok: string): Promise<boolean> => {
    setBusy(true)
    const error = await post(url, body)
    setBusy(false)
    if (error) { toast.error(error); return false }
    toast.success(ok)
    router.refresh()
    return true
  }

  const setDay = (d: DayKey, v: WeekHours[DayKey]) => setWeek(w => ({ ...w, [d]: v }))
  const setOpenTime = (d: DayKey, open: string) => {
    const cur = week[d]!
    const close = toMinutes(cur.close) <= toMinutes(open) ? fromMinutes(Math.min(toMinutes(open) + 60, 24 * 60)) : cur.close
    setDay(d, { open, close })
  }
  const copyMonday = () => setWeek(w => ({ ...w, tue: w.mon, wed: w.mon, thu: w.mon, fri: w.mon }))

  const numberOk = (s: string) => Number.isFinite(Number(s)) && Number(s) > 0
  const addCourts = async (list: { name: string; type: string; isIndoor: boolean }[]) => {
    if (!numberOk(price)) { toast.error('Enter a price per hour first.'); return }
    if (peak !== '' && !numberOk(peak)) { toast.error('Check the peak price.'); return }
    await run('/api/admin/courts', {
      venueSlug: venue.slug,
      courts: list.map(c => ({ ...c, pricePerHour: Number(price), pricePerHourPeak: peak === '' ? null : Number(peak) })),
    }, list.length === 1 ? 'Court added' : `${list.length} courts added`)
  }
  const addAnother = () => {
    let n = courts.length + 1
    while (have.has(`court ${n}`)) n++
    return addCourts([{ name: `Court ${n}`, type: courts[courts.length - 1]?.type ?? listed[0]?.type ?? 'Doubles', isIndoor: listed[0]?.isIndoor ?? true }])
  }


  const Header = ({ back }: { back?: boolean }) => (
    <>
      {/* The club picker under the title, on the left, the same place as on every other club page. */}
      <div className="flex flex-wrap items-center justify-between gap-3 mt-5">
        {clubs.length > 1
          ? <ClubPicker choices={clubs.map(c => ({ slug: c.slug, name: `${c.name} · ${STATUS_TEXT[c.status]}` }))} current={venue.slug} hrefPrefix="/admin/setup?venue=" className="w-full lg:w-auto" />
          : <span className="inline-flex items-center rounded-full px-3.5 text-[12.5px] font-bold" style={{ minHeight: 40, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>{venue.name}</span>}
        {back && <button type="button" onClick={() => setStep('home')} className="inline-flex items-center text-[13px] font-bold" style={{ minHeight: 40, color: 'var(--brand-primary-text)' }}>‹ Setup</button>}
      </div>
      <Progress done={doneCount - 1} />
    </>
  )

  // ------------------------------------------------------------- the prompt flow
  // One question at a time, read straight down. Answered questions fold into a one-line card with a
  // Change link; the open question sits under them; what is still to come is shown dimmed. Once the
  // club is set up, the page is simply its answers plus its settings, stacked.
  const selectStyle = { minHeight: 40, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' } as const
  const inputStyle = { minHeight: 46, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' } as const
  const first = courts[0]
  const next: Step = !hoursDone ? 'hours' : !courtsDone ? 'courts' : 'live'
  const eff: Step = step === 'home' ? next : step
  type Q = 'hours' | 'courts' | 'live'
  const order: Q[] = ['hours', 'courts', 'live']
  const qLabel: Record<Q, string> = { hours: 'What are your opening hours?', courts: 'Courts and prices', live: isOpen ? 'Open for booking' : 'Ready to open?' }
  const hoursText = hoursDone ? describeWeek(savedHours).join(' · ') : ''
  const courtsText = courtsDone ? `${courts.length} ${courts.length === 1 ? 'court' : 'courts'}${first ? ` · ${formatPrice(first.pricePerHour, currency)}/hr${first.pricePerHourPeak != null ? ` · ${formatPrice(first.pricePerHourPeak, currency)} peak` : ''}` : ''}` : ''
  const answered = (key: string, label: string, value: React.ReactNode, onChange?: () => void) => (
    <div key={key} className="flex items-center gap-3.5 rounded-[20px] px-4 py-3.5" data-testid={`answered-${key}`} style={{ ...card }}>
      <span className="flex items-center justify-center rounded-full shrink-0 text-[13px] font-extrabold" style={{ width: 26, height: 26, background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)' }} aria-hidden>✓</span>
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: 'var(--text-subtle)' }}>{label}</div>
        <div className="text-[15px] font-bold sm:truncate" style={{ color: 'var(--text-primary)' }}>{value}</div>
      </div>
      {onChange && <button type="button" onClick={onChange} className="text-[13px] font-bold shrink-0" style={{ color: 'var(--link-change)' }} aria-label={`Change ${label}`}>Change</button>}
    </div>
  )
  const ask = (title: string, subtitle: string | undefined, children: React.ReactNode) => (
    <div className="rounded-[20px] p-5 sm:p-6" data-testid="open-question" style={{ ...card, border: '1.5px solid var(--brand-primary)', boxShadow: '0 0 0 4px var(--brand-primary-muted)' }}>
      <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.1em', color: 'var(--brand-primary-text)' }}>Question {order.indexOf(eff) + 1} of {order.length}</div>
      <h2 className="text-xl font-extrabold mt-0.5" style={{ color: 'var(--text-primary)' }}>{title}</h2>
      {subtitle && <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>{subtitle}</p>}
      <div className="flex flex-col [&>*:first-child]:mt-4">{children}</div>
    </div>
  )
  const stack = 'flex flex-col gap-4 [&>*]:mt-0'
  // A club that is open gets the bento board. Setting one up (or closed) keeps the one-question-at-a-time flow.
  const bento = eff === 'live' && isOpen
  const regularsCard = regulars ? (
<div className="rounded-[20px] p-5" style={card} data-testid="regulars-rules">
          <div className="flex items-center gap-3">
            <span className="min-w-0">
              <span className="block text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: 'var(--text-subtle)' }}>Weekly regulars</span>
              <span className="block text-[26px] font-black leading-tight mt-1" style={{ letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>{!regulars.enabled ? 'Off' : regulars.peakCap != null ? `Up to ${regulars.peakCap}` : 'No limit'}</span>
              <span className="block text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>{regulars.enabled ? 'Players can book the same time every week' : 'Players can only book one court at a time'}</span>
            </span>
            <span className="ml-auto">
              <Switch on={regulars.enabled} label="Weekly regulars" disabled={busy}
                onClick={() => { void run('/api/admin/regulars-settings', { venueSlug: venue.slug, enabled: !regulars.enabled }, !regulars.enabled ? 'Regulars are on' : 'Regulars are off') }} />
            </span>
          </div>
          {regulars.enabled && (
            <div className="mt-3 pt-3" style={{ borderTop: '1px solid var(--border)' }}>
              <label className="block text-xs font-bold" htmlFor="regular-cap" style={{ color: 'var(--text-muted)' }}>Most courts regulars can hold at one peak time</label>
              <div className="flex gap-2 mt-2">
                <input id="regular-cap" inputMode="numeric" value={capText} onChange={e => setCapText(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))} placeholder="No limit"
                  className="flex-1 min-w-0 rounded-xl px-3 text-sm" style={{ minHeight: 44, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} />
                <button type="button" disabled={busy} className="shrink-0 rounded-xl px-4 text-sm font-bold disabled:opacity-50" style={{ minHeight: 44, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
                  onClick={() => { void run('/api/admin/regulars-settings', { venueSlug: venue.slug, peakCap: capText === '' ? null : Number(capText) }, capText === '' ? 'No limit on regulars at peak' : `Regulars can hold up to ${capText} ${capText === '1' ? 'court' : 'courts'} at peak`) }}>
                  Save
                </button>
              </div>
              <p className="text-[11px] mt-2 leading-relaxed" style={{ color: 'var(--text-subtle)' }}>Peak is weekday evenings (5 to 9pm) and weekends. Leave it blank for no limit, so regulars could hold every court. Walk-ins always have what is left.</p>
            </div>
          )}
        </div>
  ) : null

  const giftCard = giftCards !== null ? (
    <div className="rounded-[20px] p-5" style={card} data-testid="gift-cards-setting">
      <div className="flex items-center gap-3">
        <span className="min-w-0">
          <span className="block text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: 'var(--text-subtle)' }}>Gift cards</span>
          <span className="block text-[26px] font-black leading-tight mt-1" style={{ letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>{giftCards ? 'On' : 'Off'} <span className="text-[14px] font-bold" style={{ letterSpacing: 0, color: 'var(--text-muted)' }}>at {venue.name}</span></span>
          <span className="block text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>{giftCards ? `Players can buy gift cards for ${venue.name}. At Christmas its players see a card on Home.` : `Nobody can buy a gift card for ${venue.name}. Cards already sold still work.`} Each club has its own switch.</span>
        </span>
        <span className="ml-auto">
          <Switch on={giftCards} label="Gift cards" disabled={busy}
            onClick={() => { void run('/api/admin/venue-settings', { venueSlug: venue.slug, giftCards: !giftCards }, !giftCards ? 'Gift cards are on' : 'Gift cards are off') }} />
        </span>
      </div>
    </div>
  ) : null

  return (
    <div className="w-full flex flex-col">
      <Header />
      <h1 className="order-first text-2xl font-semibold leading-tight">
        {liveDone ? `${venue.name} is open for booking` : `Get ${venue.name} ready for bookings`}
      </h1>
      <p className="order-first text-sm mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
        {liveDone ? 'Change any of it below, any time.' : "A few quick questions and players can book courts. You can change any of it later."}
      </p>
      <div className={`${stack} mt-4`}>
        {bento
          ? <p data-testid="answered-club" className="text-sm -mt-2" style={{ color: 'var(--text-muted)' }}>{venue.name} · {venue.address}</p>
          : answered('club', 'Your club', <>{venue.name} · {venue.address}</>)}
        {!bento && hoursDone && eff !== 'hours' && answered('hours', 'Opening hours', hoursText, () => setStep('hours'))}
        {!bento && courtsDone && eff !== 'courts' && answered('courts', 'Courts and prices', courtsText, () => setStep('courts'))}

        {eff === 'hours' && ask(qLabel.hours, "The hours players can book. Times outside them aren't offered.", <>
        <div className="rounded-[20px] overflow-hidden mt-4" style={card}>
            {DAY_KEYS.map(d => {
              const h = week[d]
              return (
                <div key={d} className="flex items-center gap-2 px-3.5 py-2.5" style={{ minHeight: 58, borderBottom: '1px solid var(--border)' }}>
                  <span className="w-10 text-[13px] font-extrabold shrink-0" style={{ color: 'var(--text-primary)' }}>{DAY_NAMES[d]}</span>
                  {h ? (
                    <>
                      <select aria-label={`${DAY_NAMES[d]} opens`} value={h.open} onChange={e => setOpenTime(d, e.target.value)} className="min-w-0 flex-1 rounded-[10px] px-1.5 text-[13px] font-bold" style={selectStyle}>
                        {TIME_CHOICES.filter(t => t !== '24:00').map(t => <option key={t} value={t}>{fmtClock(t)}</option>)}
                      </select>
                      <span aria-hidden style={{ color: 'var(--text-subtle)' }}>–</span>
                      <select aria-label={`${DAY_NAMES[d]} closes`} value={h.close} onChange={e => setDay(d, { open: h.open, close: e.target.value })} className="min-w-0 flex-1 rounded-[10px] px-1.5 text-[13px] font-bold" style={selectStyle}>
                        {TIME_CHOICES.filter(t => toMinutes(t) > toMinutes(h.open)).map(t => <option key={t} value={t}>{fmtClock(t)}</option>)}
                      </select>
                    </>
                  ) : <span className="text-[12.5px] font-semibold" style={{ color: 'var(--text-subtle)' }}>Closed</span>}
                  <span className="ml-auto"><Switch on={!!h} label={`${DAY_NAMES[d]} open`} onClick={() => setDay(d, h ? null : { open: '07:00', close: '22:00' })} /></span>
                </div>
              )
            })}
          </div>
          {week.mon && <Ghost onClick={copyMonday}>Copy Monday to all weekdays</Ghost>}
          <Primary disabled={busy} onClick={async () => { if (await run('/api/admin/venue-settings', { venueSlug: venue.slug, hours: week }, 'Opening hours saved')) setStep('courts') }}>
            {busy ? 'Saving…' : 'Save and continue'}
          </Primary>
        </>)}

        {eff === 'courts' && ask(qLabel.courts, listed.length > 0 ? `${venue.name} lists ${listed.length} ${listed.length === 1 ? 'court' : 'courts'}. Add ${listed.length === 1 ? 'it' : 'them'} in one go, then set the prices.` : 'Set the price, then add your courts.', <>
        <div className="flex gap-2.5 mt-4">
          {([['Price per hour', price, setPrice, '48'], ['Peak price', peak, setPeak, 'same']] as const).map(([label, val, set, ph]) => (
            <label key={label} className="flex-1 block">
              <span className="block text-[11px] font-extrabold uppercase mb-1.5" style={sectionLabel}>{label}</span>
              <span className="flex items-center gap-1.5 rounded-xl px-3.5" style={inputStyle}>
                <span style={{ color: 'var(--text-subtle)' }}>{symbol}</span>
                <input inputMode="decimal" value={val} onChange={e => set(e.target.value.replace(/[^0-9.]/g, ''))} placeholder={ph}
                  className="w-full bg-transparent text-[15px] font-bold outline-none" style={{ color: 'var(--text-primary)' }} aria-label={label} />
              </span>
            </label>
          ))}
        </div>
        <p className="text-[11.5px] mt-2 leading-relaxed" style={{ color: 'var(--text-subtle)' }}>Peak is weekends and 5&ndash;9pm. Leave the peak price empty to charge the normal price all week.</p>
        {toAdd.length > 0 && (
          <Primary disabled={busy} onClick={() => addCourts(toAdd)}>
            {busy ? 'Adding…' : courts.length === 0 ? `Add all ${toAdd.length} ${toAdd.length === 1 ? 'court' : 'courts'}` : `Add the other ${toAdd.length} listed ${toAdd.length === 1 ? 'court' : 'courts'}`}
          </Primary>
        )}
        {courts.length > 0 && (
          <>
            <div className="text-[11px] font-extrabold uppercase mt-5 mb-2 px-0.5" style={sectionLabel}>Courts added</div>
            <div className="rounded-[20px] overflow-hidden" style={card}>
              {courts.map(c => (
                <Link key={c.id} href={`/admin?tab=courts&venue=${encodeURIComponent(venue.slug)}`} className="flex items-center gap-3 px-3.5 py-3" style={{ minHeight: 64, borderBottom: '1px solid var(--border)' }}>
                  <span className="min-w-0"><span className="block text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{c.name}</span><span className="block text-[11.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{c.type}</span></span>
                  <span className="ml-auto text-right text-[13px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{formatPrice(c.pricePerHour, currency)}/hr
                    {c.pricePerHourPeak != null && <span className="block text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>{formatPrice(c.pricePerHourPeak, currency)} peak</span>}</span>
                  <span aria-hidden className="text-lg" style={{ color: 'var(--text-subtle)' }}>›</span>
                </Link>
              ))}
            </div>
            <p className="text-[11.5px] mt-2 px-1" style={{ color: 'var(--text-subtle)' }}>Tap a court to rename it or change its price.</p>
          </>
        )}
        <Ghost onClick={() => { void addAnother() }}>+ Add another court</Ghost>
        <Primary disabled={courts.length === 0} onClick={() => setStep('home')}>Continue</Primary>
        </>)}

        {bento && (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.8fr)] lg:items-start">
            <div className="flex flex-col gap-4 min-w-0">
              {/* Open for booking: the big blue card */}
              <section className="rounded-[20px] p-5 lg:p-6 flex items-center gap-4" data-testid="open-hero" style={{ background: 'linear-gradient(160deg, #2c5fc4, #1d3f8d)', color: '#fff' }}>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: '#cfe0ff' }}>Open for booking</div>
                  <div className="font-black leading-tight mt-1.5 text-[30px]" style={{ letterSpacing: '-0.03em' }}>{isOpen ? "You're open" : 'Not open yet'}</div>
                  <div className="text-[13px] mt-1" style={{ color: '#cfe0ff' }}>{isOpen ? 'Players can see and book your courts' : 'Players see "Not taking bookings right now" until you switch this on'}</div>
                </div>
                <Switch on={isOpen} label="Open for booking" disabled={busy || courts.length === 0}
                  onClick={() => { void run('/api/admin/venue-settings', { venueSlug: venue.slug, isOpen: !isOpen }, !isOpen ? `${venue.name} is open for booking` : 'Closed to players') }} />
              </section>

              <div className="grid gap-4 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                {/* Opening hours: the week at a glance */}
                <div className="rounded-[20px] p-5" style={card} data-testid="answered-hours">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: 'var(--text-subtle)' }}>Opening hours</div>
                    <button type="button" onClick={() => setStep('hours')} className="text-[13px] font-bold" style={{ color: 'var(--link-change)' }} aria-label="Change Opening hours">Change</button>
                  </div>
                  <div className="flex items-end gap-2 mt-4" style={{ height: 64 }} aria-hidden>
                    {DAY_KEYS.map(d => {
                      const h = savedHours?.[d] ?? null
                      const hours = h ? Math.max(0, (toMinutes(h.close) - toMinutes(h.open)) / 60) : 0
                      return <div key={d} className="flex-1" style={{ height: h ? `${Math.max(18, Math.min(100, (hours / 16) * 100))}%` : '12%', borderRadius: '6px 6px 3px 3px', background: h ? 'linear-gradient(180deg, #5b8fe6, var(--brand-primary))' : 'var(--bg-raised)' }} />
                    })}
                  </div>
                  <div className="flex gap-2 mt-2.5" aria-hidden>{DAY_KEYS.map(d => <span key={d} className="flex-1 text-center text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>{DAY_NAMES[d].slice(0, 3)}</span>)}</div>
                  <div className="text-[12.5px] mt-4 font-bold leading-relaxed" style={{ color: 'var(--text-primary)' }}>{hoursDone ? describeWeek(savedHours).map(l => <div key={l} className="whitespace-nowrap">{l}</div>) : 'Not set (7:00 am–10:00 pm)'}</div>
                </div>
                {/* Courts and prices */}
                <div className="rounded-[20px] p-5" style={card} data-testid="answered-courts">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: 'var(--text-subtle)' }}>Courts and prices</div>
                    <button type="button" onClick={() => setStep('courts')} className="text-[13px] font-bold" style={{ color: 'var(--link-change)' }} aria-label="Change Courts and prices">Change</button>
                  </div>
                  <div className="font-black leading-none mt-3 text-[34px]" style={{ letterSpacing: '-0.03em', color: 'var(--text-primary)' }}>{courts.length} <span className="text-[15px] font-extrabold" style={{ color: 'var(--text-muted)' }}>{courts.length === 1 ? 'court' : 'courts'}</span></div>
                  <div className="text-[12.5px] mt-2 font-bold" style={{ color: 'var(--text-primary)' }}>{courtsText.replace(/^\d+ courts? · /, '')}</div>
                </div>
              </div>

              {memberships && <MembershipPlans venueSlug={venue.slug} currency={currency} plans={memberships.plans} stats={memberships.stats} examplePrice={memberships.examplePrice} />}
            </div>

            <div className="flex flex-col gap-4 min-w-0">
              {bookingLink && <BookingLinkCard venueSlug={venue.slug} venueName={venue.name} origin={bookingLink.origin} summary={bookingLink.summary} currency={currency} />}
              {regularsCard}
              {giftCard}
              {coaches && <CoachesSettings venueSlug={venue.slug} coaches={coaches} currency={currency} />}
              <BriefingSettings venueSlug={venue.slug} settings={briefing} />
              <CancellationSettings venueSlug={venue.slug} rule={cancellation} />
              <RunningCostsSettings venueSlug={venue.slug} costs={runningCosts} currency={currency} />
              <ClubPayouts venueSlug={venue.slug} returning={stripeReturn} />
            </div>
          </div>
        )}

        {eff === 'live' && !isOpen && <>
          {ask(qLabel.live, 'Check it over. You can change any of this later.', <>
      <div className="rounded-[20px] overflow-hidden mt-4" style={card}>
        {[
          ['Club', venue.name],
          ['Hours', hoursDone ? describeWeek(savedHours).join('\n') : 'Not set (7:00 am–10:00 pm)'],
          ['Courts', courts.length > 0 ? `${courts.length} ${courts.length === 1 ? 'court' : 'courts'}` : 'None yet'],
          ['Prices', first ? `${formatPrice(first.pricePerHour, currency)}/hr${first.pricePerHourPeak != null ? ` · ${formatPrice(first.pricePerHourPeak, currency)} peak` : ''}` : '—'],
        ].map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 px-3.5 py-3 text-[13px]" style={{ borderBottom: '1px solid var(--border)' }}>
            <span style={{ color: 'var(--text-muted)' }}>{k}</span>
            <span className="font-bold text-right whitespace-pre-line" style={{ color: 'var(--text-primary)' }}>{v}</span>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-3 rounded-2xl mt-4 px-3.5 py-3.5" style={{ ...card, border: '1px solid var(--brand-primary)', minHeight: 72 }}>
        <span className="min-w-0">
          <span className="block text-[15px] font-extrabold" style={{ color: 'var(--text-primary)' }}>Open for booking</span>
          <span className="block text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>{isOpen ? 'Players can see and book your courts' : 'Players see "Not taking bookings right now" until you switch this on'}</span>
        </span>
        <span className="ml-auto">
          <Switch on={isOpen} label="Open for booking" disabled={busy || courts.length === 0}
            onClick={() => { void run('/api/admin/venue-settings', { venueSlug: venue.slug, isOpen: !isOpen }, !isOpen ? `${venue.name} is open for booking` : 'Closed to players') }} />
        </span>
      </div>

          </>)}
        </>}


        {eff !== 'live' && <div className="text-[11.5px] font-extrabold uppercase mt-2 px-0.5" style={sectionLabel}>More settings</div>}
      {!bento && regularsCard}
      {!bento && giftCard}
      {!bento && coaches && <CoachesSettings venueSlug={venue.slug} coaches={coaches} currency={currency} />}
          {!bento && <>
            {bookingLink && <BookingLinkCard venueSlug={venue.slug} venueName={venue.name} origin={bookingLink.origin} summary={bookingLink.summary} currency={currency} />}
            <BriefingSettings venueSlug={venue.slug} settings={briefing} />
            <CancellationSettings venueSlug={venue.slug} rule={cancellation} />
            <RunningCostsSettings venueSlug={venue.slug} costs={runningCosts} currency={currency} />
            <ClubPayouts venueSlug={venue.slug} returning={stripeReturn} />
            {memberships && <MembershipPlans venueSlug={venue.slug} currency={currency} plans={memberships.plans} stats={memberships.stats} examplePrice={memberships.examplePrice} />}
          </>}

        {eff === 'live' && !bento && <>
          <Primary onClick={() => router.push(isOpen ? `/admin/today?venue=${encodeURIComponent(venue.slug)}` : '/admin/setup?venue=' + encodeURIComponent(venue.slug))}>
            {isOpen ? 'Done' : 'Save for later'}
          </Primary>
          <p className="text-xs rounded-2xl px-3.5 py-3 leading-relaxed" style={{ background: 'var(--brand-primary-muted)', border: '1px solid var(--brand-primary)', color: 'var(--text-muted)' }}>
            Bookings show on your Today screen as soon as the first one comes in.
          </p>
        </>}

      </div>
    </div>
  )
}
