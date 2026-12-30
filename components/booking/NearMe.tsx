'use client'

import { PinIcon } from '@/components/ui/Icons'
import { BookRow } from '@/components/booking/BookCards'
import { SURFACE } from '@/components/ui/PageParts'
import { Fragment, useState, type ReactNode } from 'react'
import toast from 'react-hot-toast'
import type { Venue } from '@/lib/venues'
import type { OfferLite } from '@/lib/offer-rules'
import { CLOSED_SHORT, isOpenForBooking, type VenueSettingsMap } from '@/lib/venue-settings'
import { NEAR_RADIUS_KM, dealAt, dealLabel, formatKm, rankNearby, withinRadius, type LatLng } from '@/lib/nearby'
import { localDateStr } from '@/lib/utils'

type Phase = 'ask' | 'locating' | 'list' | 'denied'
type Filter = 'all' | 'deal' | 'open'
const SHOWN = 8

// "Clubs near you". The phone's position is read once, here, and used only to sort the
// list: it is held in this component's state and never sent anywhere or stored.
// `frame` is the booking step's own heading, back arrow and "1 of 8" (BookingFlow), so this looks like every other step.
export default function NearMe({ venues, courtCounts, settings, offers, homeSlug, frame, onPick, onFallback }: {
  venues: Venue[]
  courtCounts: Record<string, number>
  settings: VenueSettingsMap
  offers: OfferLite[]
  homeSlug: string | null
  frame: (children: ReactNode, o: { title: string; subtitle?: ReactNode }) => JSX.Element
  onPick: (v: Venue) => void
  onFallback: () => void
}) {
  const [phase, setPhase] = useState<Phase>('ask')
  const [pos, setPos] = useState<LatLng | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [all, setAll] = useState(false)
  const [far, setFar] = useState(false) // also show clubs beyond the radius

  const locate = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) { setPhase('denied'); return }
    setPhase('locating')
    navigator.geolocation.getCurrentPosition(
      p => { setPos({ lat: p.coords.latitude, lng: p.coords.longitude }); setPhase('list') },
      () => setPhase('denied'),
      { timeout: 10000, maximumAge: 300000 },
    )
  }

  const nowMs = Date.now(), today = localDateStr()
  const items = venues.map(v => {
    return { v, slug: v.slug, lat: v.lat, lng: v.lng, approx: v.approx, bookable: isOpenForBooking(settings, v.slug) && (courtCounts[v.slug] ?? 0) > 0, switchedOff: !isOpenForBooking(settings, v.slug) && (courtCounts[v.slug] ?? 0) > 0 }
  })
  const ranked = pos ? rankNearby(items, pos).map(r => ({ ...r, deal: dealAt(offers, r.slug, nowMs) })) : []
  const nearby = withinRadius(ranked)
  const pool = far ? ranked : nearby
  const rows = pool.filter(r => filter === 'all' || (filter === 'deal' ? !!r.deal : r.bookable))
  const shown = all || filter !== 'all' ? rows : rows.slice(0, SHOWN)

  const line = (label: string, onClick: () => void, testId: string) => (
    <button type="button" onClick={onClick} data-testid={testId} className="near-line w-full flex items-center justify-between gap-3 text-left text-[14.5px] font-extrabold" style={{ minHeight: 50, color: 'var(--brand-primary-text)' }}>
      <span>{label}</span><span aria-hidden>›</span>
    </button>
  )
  const lines = (...rows: (JSX.Element | false)[]) => <div className="rounded-[20px] px-4 mt-3.5 divide-y divide-[var(--border)]" style={SURFACE}>{rows.map((r, i) => r && <Fragment key={i}>{r}</Fragment>)}</div>
  const cityInstead = line('Pick a city instead', onFallback, 'near-city')

  if (phase !== 'list') {
    const denied = phase === 'denied'
    return frame(
      <div data-testid="near-me">
        <div className="rounded-[20px] p-5" style={SURFACE}>
          <div className="flex items-start gap-3.5">
            <span aria-hidden className="shrink-0 grid place-items-center rounded-[16px] text-white" style={{ width: 52, height: 52, background: 'linear-gradient(160deg, #2c5fc4, #1d3f8d)' }}><PinIcon size={24} /></span>
            <div className="min-w-0">
              <div className="text-[17px] font-black leading-tight" style={{ color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>{denied ? <>We couldn&apos;t get your location</> : 'Use your location?'}</div>
              <p className="text-[13.5px] mt-1.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                {denied ? <>You may have said no, or your phone has location switched off. You can allow it in your browser&apos;s settings and try again, or pick a city instead.</>
                  : <>We&apos;ll use it once, on your phone, to put the closest clubs first. <b style={{ color: 'var(--text-primary)' }}>We don&apos;t save it or share it.</b></>}
              </p>
            </div>
          </div>
          <button type="button" onClick={locate} disabled={phase === 'locating'} data-testid="near-locate" className="btn-main btn-main-lime w-full mt-4 disabled:opacity-60" style={{ borderRadius: 14, minHeight: 48 }}>
            {phase === 'locating' ? 'Finding clubs near you…' : denied ? 'Try again' : 'Use my location'}
          </button>
        </div>
        {lines(cityInstead)}
      </div>, { title: 'Find a club near you' })
  }

  // The filters show only when they'd change the list: a deal on somewhere, or a club that isn't taking bookings yet.
  const filters: [Filter, string][] = [['all', 'All'], ...(pool.some(r => r.deal) ? [['deal', 'Deals'] as [Filter, string]] : []), ...(pool.some(r => r.bookable) && pool.some(r => !r.bookable) ? [['open', 'Open for booking'] as [Filter, string]] : [])]
  const further = !far && ranked.length > nearby.length
  return frame(
    <div data-testid="near-me">
      {filters.length > 1 && (
        <div className="flex gap-2 mb-3 flex-wrap" role="group" aria-label="Filter clubs">
          {filters.map(([k, label]) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className="rounded-full px-4 text-[13px] font-extrabold" style={{ minHeight: 40, ...(filter === k ? { background: 'var(--brand-primary-muted)', border: '1px solid var(--brand-primary)', color: 'var(--brand-primary-text)' } : { background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-muted)' }) }}>{label}</button>
          ))}
        </div>
      )}
      <div className="grid gap-3" data-testid="near-list">
        {shown.map(r => {
          const known = r.km !== null && r.precise, mine = r.slug === homeSlug, street = r.v.address.split(',').slice(0, 2).join(',')
          const deal = r.deal ? dealLabel(r.deal, today) : null
          return (
            <BookRow key={r.slug} testid="near-club" extra={{ 'data-club': r.slug }} value={known ? formatKm(r.km as number) : <PinIcon size={20} />} unit={known ? 'km' : undefined} muted={!r.bookable} dim={!r.bookable} you={mine}
              eyebrow={mine && deal ? 'Your club' : undefined} title={r.v.name} sub={!r.bookable ? (r.switchedOff ? CLOSED_SHORT : 'Courts coming soon') : known ? street : `In ${r.v.region}, ${street}`}
              chip={deal ? { text: deal, kind: 'green' } : mine ? { text: 'Your club', kind: 'lime' } : undefined}
              onClick={() => { if (r.bookable) onPick(r.v); else toast.error(`${r.v.name} isn't taking bookings on PadelTech yet`) }} />
          )
        })}
        {shown.length === 0 && (
          <div className="rounded-[20px] px-4 py-5 text-[14px] leading-relaxed" data-testid="none-nearby" style={{ ...SURFACE, color: 'var(--text-muted)' }}>
            {filter === 'deal' ? 'No deals on right now.' : filter === 'open' ? `No clubs open for booking within ${NEAR_RADIUS_KM} km.` : `No clubs within ${NEAR_RADIUS_KM} km of you.`}
          </div>
        )}
      </div>
      {lines(
        !all && filter === 'all' && rows.length > SHOWN && line(`Show all ${rows.length} clubs`, () => setAll(true), 'near-all'),
        further && line(shown.length === 0 ? 'Show the nearest clubs anyway' : 'Show clubs further away', () => setFar(true), 'show-further'),
        cityInstead,
      )}
    </div>, {
      title: far ? 'Clubs near you' : `Clubs within ${NEAR_RADIUS_KM} km`,
      subtitle: <>Using your location · <button type="button" onClick={() => { setPos(null); setPhase('ask') }} className="font-extrabold" style={{ color: 'var(--link-change)' }}>Change</button></>,
    })
}
