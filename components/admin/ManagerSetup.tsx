'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import ClubPicker from '@/components/ui/ClubPicker'
import CoachesSettings from '@/components/admin/CoachesSettings'
import HireSettingsPanel from '@/components/hire/HireSettingsPanel'
import type { HireSettings } from '@/lib/hire-rules'
import type { Coach } from '@/lib/lessons'
import type { CurrencyCode } from '@/lib/currency'
import { DAY_KEYS, DAY_NAMES, TIME_CHOICES, defaultWeek, fromMinutes, toMinutes, type DayKey, type WeekHours } from '@/lib/venue-hours'

// Opening hours fit a phone: "7am", "10:30pm", "midnight".
const shortClock = (t: string) => { if (t === '24:00' || t === '00:00') return 'midnight'; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''}${h < 12 ? 'am' : 'pm'}` }

// A manager's part of Club settings: opening hours, courts (name, prices, indoor or outdoor, closed or open, add one)
// and coaches with their prices. Every price a manager sets or changes sends the owner a short note.
const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const
const label = { letterSpacing: '0.12em', color: 'var(--text-subtle)' } as const
const field = { minHeight: 40, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' } as const

type CourtRow = { id: string; name: string; isIndoor: boolean; isActive: boolean; price: number; peak: number | null }

async function post(url: string, body: object): Promise<string | null> {
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await res.json().catch(() => ({}))
    return res.ok ? null : (d.error ?? 'Could not save.')
  } catch { return 'Could not save. Check your connection and try again.' }
}

function PriceBox({ label: l, sym, value, onChange, placeholder, testId }: { label: string; sym: string; value: string; onChange: (v: string) => void; placeholder?: string; testId: string }) {
  return (
    <label className="flex items-center gap-1 rounded-[10px] px-2.5 shrink-0" style={{ ...field, width: 142 }}>
      <span className="text-[11px] font-extrabold whitespace-nowrap" style={{ color: 'var(--text-subtle)' }}>{l}</span>
      <span className="text-[13px] font-bold ml-auto" style={{ color: 'var(--text-muted)' }}>{sym}</span>
      <input inputMode="decimal" value={value} placeholder={placeholder} aria-label={`${l} price per hour`} data-testid={testId}
        onChange={e => onChange(e.target.value.replace(/[^0-9.]/g, '').slice(0, 7))} className="w-12 bg-transparent text-[14px] font-bold text-right outline-none" style={{ color: 'var(--text-primary)' }} />
    </label>
  )
}

function Switch({ on, onClick, label: aria }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={aria} onClick={onClick} className="shrink-0 relative rounded-full"
      style={{ width: 46, height: 26, background: on ? 'var(--today-block-bg)' : 'var(--bg-raised)', border: on ? 'none' : '1px solid var(--border)' }}>
      <span style={{ position: 'absolute', top: 3, left: on ? 23 : 3, width: 20, height: 20, borderRadius: '50%', background: on ? 'var(--today-block-fg)' : 'var(--text-subtle)', transition: 'left 120ms' }} />
    </button>
  )
}

export default function ManagerSetup({ clubs, venue, hours, courts, coaches, currency, hire = null }: {
  clubs: { slug: string; name: string }[]; venue: { slug: string; name: string }; hours: WeekHours | null
  courts: CourtRow[]; coaches: Coach[] | null; currency: CurrencyCode; hire?: HireSettings | null
}) {
  const router = useRouter()
  const [week, setWeek] = useState<WeekHours>(hours ?? defaultWeek())
  const [busy, setBusy] = useState<string | null>(null)
  const [names, setNames] = useState<Record<string, string>>(Object.fromEntries(courts.map(c => [c.id, c.name])))
  const [prices, setPrices] = useState<Record<string, { p: string; k: string }>>(Object.fromEntries(courts.map(c => [c.id, { p: String(c.price), k: c.peak == null ? '' : String(c.peak) }])))
  const [first, setFirst] = useState({ p: '', k: '' })
  const sym = currency === 'zar' ? 'R' : '$'

  const run = async (key: string, url: string, body: object, ok: string) => {
    setBusy(key)
    const error = await post(url, body)
    setBusy(null)
    if (error) { toast.error(error); return false }
    toast.success(ok); router.refresh(); return true
  }
  const setDay = (d: DayKey, v: WeekHours[DayKey]) => setWeek(w => ({ ...w, [d]: v }))
  const setOpen = (d: DayKey, open: string) => {
    const cur = week[d]!
    setDay(d, { open, close: toMinutes(cur.close) <= toMinutes(open) ? fromMinutes(Math.min(toMinutes(open) + 60, 24 * 60)) : cur.close })
  }
  const open = courts.filter(c => c.isActive), closed = courts.filter(c => !c.isActive)
  const nextName = () => { const have = new Set(courts.map(c => c.name.toLowerCase())); let n = courts.length + 1; while (have.has(`court ${n}`)) n++; return `Court ${n}` }

  const courtRow = (c: CourtRow) => (
    <div key={c.id} className="flex flex-wrap items-center gap-2 py-3" style={{ borderTop: '1px solid var(--border)', opacity: c.isActive ? 1 : 0.6 }} data-testid="mgr-court">
      <input value={names[c.id] ?? c.name} onChange={e => setNames(n => ({ ...n, [c.id]: e.target.value.slice(0, 40) }))} aria-label={`${c.name} name`}
        className="flex-1 min-w-[120px] rounded-[10px] px-3 text-[14px] font-bold" style={field} data-testid="mgr-court-name" />
      {(names[c.id] ?? c.name).trim() !== c.name && (
        <button type="button" disabled={!!busy} onClick={() => run(`n${c.id}`, '/api/admin/courts/edit', { courtId: c.id, name: names[c.id] }, 'Court renamed')}
          className="rounded-[10px] px-3 text-[13px] font-extrabold" style={{ minHeight: 40, background: '#d4f53c', color: '#17240a' }} data-testid="mgr-court-save">Save</button>
      )}
      <PriceBox label="Off-peak" sym={sym} value={prices[c.id]?.p ?? ''} onChange={v => setPrices(x => ({ ...x, [c.id]: { ...x[c.id], p: v } }))} testId="mgr-court-price" />
      <PriceBox label="Peak" sym={sym} value={prices[c.id]?.k ?? ''} placeholder="Same" onChange={v => setPrices(x => ({ ...x, [c.id]: { ...x[c.id], k: v } }))} testId="mgr-court-peak" />
      {(Number(prices[c.id]?.p) !== c.price || (prices[c.id]?.k === '' ? null : Number(prices[c.id]?.k)) !== c.peak) && (
        <button type="button" disabled={!!busy || !Number(prices[c.id]?.p)} onClick={() => run(`p${c.id}`, '/api/admin/courts/edit', { courtId: c.id, pricePerHour: prices[c.id].p, pricePerHourPeak: prices[c.id].k === '' ? null : prices[c.id].k }, `${c.name} price saved`)}
          className="rounded-[10px] px-3 text-[13px] font-extrabold" style={{ minHeight: 40, background: '#d4f53c', color: '#17240a' }} data-testid="mgr-court-price-save">Save price</button>
      )}
      <div className="flex p-[3px] rounded-full shrink-0" style={{ background: 'var(--bg-raised)' }} role="group" aria-label={`${c.name}: indoor or outdoor`}>
        {([true, false] as const).map(v => (
          <button key={String(v)} type="button" aria-pressed={c.isIndoor === v} disabled={!!busy}
            onClick={() => c.isIndoor !== v && run(`i${c.id}`, '/api/admin/courts/edit', { courtId: c.id, isIndoor: v }, `${c.name} is ${v ? 'indoor' : 'outdoor'}`)}
            className="rounded-full px-3 py-1.5 text-[12px] font-extrabold"
            style={c.isIndoor === v ? { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)' } : { color: 'var(--text-primary)' }}>{v ? 'Indoor' : 'Outdoor'}</button>
        ))}
      </div>
      <button type="button" disabled={!!busy} data-testid={c.isActive ? 'mgr-court-close' : 'mgr-court-reopen'}
        onClick={() => run(`a${c.id}`, '/api/admin/courts/edit', { courtId: c.id, isActive: !c.isActive }, c.isActive ? `${c.name} closed` : `${c.name} is open again`)}
        className="rounded-[10px] px-3 text-[12.5px] font-extrabold shrink-0" style={{ minHeight: 40, ...field }}>{c.isActive ? 'Close' : 'Reopen'}</button>
    </div>
  )

  return (
    <div className="w-full" data-testid="manager-setup">
      <h1 className="text-2xl font-semibold">Courts, hours &amp; prices</h1>
      <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Keep {venue.name} up to date. The investor gets a short note whenever a price changes.</p>
      {clubs.length > 1 && <div className="mt-4"><ClubPicker choices={clubs} current={venue.slug} hrefPrefix="/admin/setup?venue=" /></div>}

      <div className="flex flex-col gap-4 mt-5">
        <section className="rounded-[20px] p-5" style={card} data-testid="mgr-hours">
          <div className="text-[11px] font-extrabold uppercase" style={label}>Opening hours</div>
          <p className="text-[12.5px] mt-1" style={{ color: 'var(--text-muted)' }}>Players can only book inside these hours.</p>
          <div className="mt-3 rounded-[16px] overflow-hidden" style={{ border: '1px solid var(--border)' }}>
            {DAY_KEYS.map(d => {
              const h = week[d]
              return (
                <div key={d} className="flex items-center gap-2 px-3 py-2" style={{ minHeight: 54, borderBottom: '1px solid var(--border)' }}>
                  <span className="w-10 text-[13px] font-extrabold shrink-0" style={{ color: 'var(--text-primary)' }}>{DAY_NAMES[d]}</span>
                  {h ? (
                    <>
                      <select aria-label={`${DAY_NAMES[d]} opens`} value={h.open} onChange={e => setOpen(d, e.target.value)} className="min-w-0 flex-1 rounded-[10px] px-1.5 text-[13px] font-bold" style={field}>
                        {TIME_CHOICES.filter(t => t !== '24:00').map(t => <option key={t} value={t}>{shortClock(t)}</option>)}
                      </select>
                      <span aria-hidden style={{ color: 'var(--text-subtle)' }}>–</span>
                      <select aria-label={`${DAY_NAMES[d]} closes`} value={h.close} onChange={e => setDay(d, { open: h.open, close: e.target.value })} className="min-w-0 flex-1 rounded-[10px] px-1.5 text-[13px] font-bold" style={field}>
                        {TIME_CHOICES.filter(t => toMinutes(t) > toMinutes(h.open)).map(t => <option key={t} value={t}>{shortClock(t)}</option>)}
                      </select>
                    </>
                  ) : <span className="text-[12.5px] font-semibold" style={{ color: 'var(--text-subtle)' }}>Closed</span>}
                  <span className="ml-auto"><Switch on={!!h} label={`${DAY_NAMES[d]} open`} onClick={() => setDay(d, h ? null : { open: '07:00', close: '22:00' })} /></span>
                </div>
              )
            })}
          </div>
          <button type="button" disabled={!!busy} onClick={() => run('hours', '/api/admin/venue-settings', { venueSlug: venue.slug, hours: week }, 'Opening hours saved')}
            className="btn-main mt-4" data-testid="mgr-hours-save">{busy === 'hours' ? 'Saving…' : 'Save opening hours'}</button>
        </section>

        <section className="rounded-[20px] p-5" style={card} data-testid="mgr-courts">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-extrabold uppercase" style={label}>Courts</span>
            {open.length > 0 && (
              <button type="button" disabled={!!busy} data-testid="mgr-court-add" className="text-[12.5px] font-extrabold" style={{ color: 'var(--brand-primary-text)' }}
                onClick={() => { const name = nextName(); void run('add', '/api/admin/courts', { venueSlug: venue.slug, courts: [{ name, type: 'Doubles', isIndoor: open[0]?.isIndoor ?? true, pricePerHour: open[0].price, pricePerHourPeak: open[0].peak }] }, `${name} added`) }}>+ Add a court</button>
            )}
          </div>
          <p className="text-[12.5px] mt-1" style={{ color: 'var(--text-muted)' }}>Prices are per court, per hour. Peak is evenings and weekends; leave it empty to charge the same all day. A new court copies the first court&apos;s prices. Close a court for repairs; it can&apos;t be closed while it has games coming up.</p>
          <div className="mt-2">{open.map(courtRow)}</div>
          {open.length === 0 && (
            <div className="mt-3 rounded-[16px] p-4 flex flex-wrap items-end gap-2" style={{ background: 'var(--bg-raised)' }} data-testid="mgr-first-court">
              <p className="w-full text-[13.5px] font-bold" style={{ color: 'var(--text-primary)' }}>Add your first court</p>
              <PriceBox label="Off-peak" sym={sym} value={first.p} onChange={v => setFirst(f => ({ ...f, p: v }))} testId="mgr-first-price" />
              <PriceBox label="Peak" sym={sym} value={first.k} placeholder="Same" onChange={v => setFirst(f => ({ ...f, k: v }))} testId="mgr-first-peak" />
              <button type="button" disabled={!!busy || !Number(first.p)} data-testid="mgr-first-add" className="rounded-[10px] px-4 text-[13px] font-extrabold disabled:opacity-50" style={{ minHeight: 40, background: '#d4f53c', color: '#17240a' }}
                onClick={() => void run('add', '/api/admin/courts', { venueSlug: venue.slug, courts: [{ name: 'Court 1', type: 'Doubles', isIndoor: true, pricePerHour: first.p, pricePerHourPeak: first.k || null }] }, 'Court 1 added')}>Add Court 1</button>
            </div>
          )}
          {closed.length > 0 && <>
            <div className="text-[11px] font-extrabold uppercase mt-4" style={label}>Closed</div>
            <div className="mt-1">{closed.map(courtRow)}</div>
          </>}
        </section>

        {coaches && <CoachesSettings venueSlug={venue.slug} coaches={coaches} currency={currency} />}
        {hire && (
          <section className="rounded-[20px] p-5" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
            <span className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: 'var(--text-subtle)' }}>Racket &amp; ball hire</span>
            <div className="mt-2"><HireSettingsPanel venueSlug={venue.slug} settings={hire} currency={currency} /></div>
          </section>
        )}
      </div>
    </div>
  )
}
