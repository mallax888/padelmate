'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { fmtClock } from '@/lib/clock'
import ClubPicker from '@/components/ui/ClubPicker'
import CoachesSettings from '@/components/admin/CoachesSettings'
import type { Coach } from '@/lib/lessons'
import type { CurrencyCode } from '@/lib/currency'
import { DAY_KEYS, DAY_NAMES, TIME_CHOICES, defaultWeek, fromMinutes, toMinutes, type DayKey, type WeekHours } from '@/lib/venue-hours'

// A manager's part of Club settings: opening hours, courts (name, indoor or outdoor, closed or open, add one) and
// coaches. No prices anywhere: a court a manager adds takes the club's price, coach prices are the owner's.
const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const
const label = { letterSpacing: '0.12em', color: 'var(--text-subtle)' } as const
const field = { minHeight: 40, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' } as const

type CourtRow = { id: string; name: string; isIndoor: boolean; isActive: boolean }

async function post(url: string, body: object): Promise<string | null> {
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await res.json().catch(() => ({}))
    return res.ok ? null : (d.error ?? 'Could not save.')
  } catch { return 'Could not save. Check your connection and try again.' }
}

function Switch({ on, onClick, label: aria }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={aria} onClick={onClick} className="shrink-0 relative rounded-full"
      style={{ width: 46, height: 26, background: on ? 'var(--today-block-bg)' : 'var(--bg-raised)', border: on ? 'none' : '1px solid var(--border)' }}>
      <span style={{ position: 'absolute', top: 3, left: on ? 23 : 3, width: 20, height: 20, borderRadius: '50%', background: on ? 'var(--today-block-fg)' : 'var(--text-subtle)', transition: 'left 120ms' }} />
    </button>
  )
}

export default function ManagerSetup({ clubs, venue, hours, courts, coaches, currency }: {
  clubs: { slug: string; name: string }[]; venue: { slug: string; name: string }; hours: WeekHours | null
  courts: CourtRow[]; coaches: Coach[] | null; currency: CurrencyCode
}) {
  const router = useRouter()
  const [week, setWeek] = useState<WeekHours>(hours ?? defaultWeek())
  const [busy, setBusy] = useState<string | null>(null)
  const [names, setNames] = useState<Record<string, string>>(Object.fromEntries(courts.map(c => [c.id, c.name])))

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
    <div className="w-full max-w-[880px]" data-testid="manager-setup">
      <h1 className="text-2xl font-semibold">Courts, hours &amp; coaches</h1>
      <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Keep {venue.name} up to date. Prices and opening the club for booking stay with the owner.</p>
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
                        {TIME_CHOICES.filter(t => t !== '24:00').map(t => <option key={t} value={t}>{fmtClock(t)}</option>)}
                      </select>
                      <span aria-hidden style={{ color: 'var(--text-subtle)' }}>–</span>
                      <select aria-label={`${DAY_NAMES[d]} closes`} value={h.close} onChange={e => setDay(d, { open: h.open, close: e.target.value })} className="min-w-0 flex-1 rounded-[10px] px-1.5 text-[13px] font-bold" style={field}>
                        {TIME_CHOICES.filter(t => toMinutes(t) > toMinutes(h.open)).map(t => <option key={t} value={t}>{fmtClock(t)}</option>)}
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
                onClick={() => { const name = nextName(); void run('add', '/api/admin/courts', { venueSlug: venue.slug, courts: [{ name, type: 'Doubles', isIndoor: open[0]?.isIndoor ?? true }] }, `${name} added`) }}>+ Add a court</button>
            )}
          </div>
          <p className="text-[12.5px] mt-1" style={{ color: 'var(--text-muted)' }}>A new court takes the club&apos;s usual price. Close a court for repairs; it can&apos;t be closed while it has games coming up.</p>
          <div className="mt-2">{open.map(courtRow)}</div>
          {open.length === 0 && <p className="text-[13px] mt-2" style={{ color: 'var(--text-muted)' }}>Ask the owner to add the first court and its price.</p>}
          {closed.length > 0 && <>
            <div className="text-[11px] font-extrabold uppercase mt-4" style={label}>Closed</div>
            <div className="mt-1">{closed.map(courtRow)}</div>
          </>}
        </section>

        {coaches && <CoachesSettings venueSlug={venue.slug} coaches={coaches} currency={currency} canPrice={false} />}
      </div>
    </div>
  )
}
