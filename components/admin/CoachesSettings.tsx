'use client'
// Club settings › Coaches: who teaches here, what, for how much, and when. Players book them under Lessons.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import Sheet, { Choice, SheetLabel } from '@/components/ui/Sheet'
import { Note, Rows } from '@/components/ui/PageParts'
import { LimeButton, OpenRow, Panel } from '@/components/admin/PanelParts'
import { DAY_KEYS, DAY_NAMES, TIME_CHOICES, type WeekHours } from '@/lib/venue-hours'
import { fmtClock } from '@/lib/clock'
import { initials, type Coach } from '@/lib/lessons'
import { formatPrice, type CurrencyCode } from '@/lib/currency'

type Form = { id?: string; name: string; focus: string; p30: string; p60: string; p90: string; days: string[]; from: string; to: string; active: boolean }
const blank: Form = { name: '', focus: '', p30: '', p60: '', p90: '', days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'], from: '09:00', to: '18:00', active: true }
const formOf = (c: Coach): Form => {
  const on = DAY_KEYS.filter(d => c.hours?.[d])
  const first = on.length ? c.hours![on[0]]! : { open: '09:00', close: '18:00' }
  return { id: c.id, name: c.name, focus: c.focus ?? '', p30: c.price_30?.toString() ?? '', p60: c.price_60?.toString() ?? '', p90: c.price_90?.toString() ?? '', days: on, from: first.open, to: first.close, active: c.active }
}

// `canPrice` false hides prices. Owners and managers both set them now (the owner gets a note when a manager does).
export default function CoachesSettings({ venueSlug, coaches, currency, canPrice = true }: { venueSlug: string; coaches: Coach[]; currency: CurrencyCode; canPrice?: boolean }) {
  const router = useRouter()
  const [form, setForm] = useState<Form | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof Form, v: any) => setForm(f => (f ? { ...f, [k]: v } : f))
  async function save() {
    if (!form) return
    const hours = Object.fromEntries(DAY_KEYS.map(d => [d, form.days.includes(d) ? { open: form.from, close: form.to } : null])) as WeekHours
    setBusy(true)
    const res = await fetch('/api/admin/coaches', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: form.id, venueSlug, name: form.name, focus: form.focus, ...(canPrice ? { price30: form.p30, price60: form.p60, price90: form.p90 } : {}), hours, active: form.active }) }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    setBusy(false)
    if (!res?.ok) return toast.error(body.error ?? 'Could not save.')
    toast.success(form.id ? 'Coach saved' : `${form.name} added`)
    setForm(null); router.refresh()
  }
  const money = (n: number | null) => (n == null ? null : formatPrice(n, currency))
  return (
    <Panel testId="coaches-settings">
      {coaches.length > 0 && <div className="mb-3"><Rows>{coaches.map(c => (
        <OpenRow key={c.id} onClick={() => setForm(formOf(c))} dim={!c.active} testId="coach-row" title={<>{c.name}{c.active ? '' : ' · off'}</>}
          sub={[c.focus, c.price_30 == null && c.price_60 == null && c.price_90 == null ? 'No price yet' : canPrice ? [money(c.price_30) && `30 min ${money(c.price_30)}`, money(c.price_60) && `60 min ${money(c.price_60)}`, money(c.price_90) && `90 min ${money(c.price_90)}`].filter(Boolean).join(' · ') : null].filter(Boolean).join(' · ')}
          lead={<span aria-hidden className="shrink-0 w-9 h-9 rounded-[11px] grid place-items-center text-[12.5px] font-black text-white" style={{ background: 'linear-gradient(160deg,#3a73dc,#1d3f8d)' }}>{initials(c.name)}</span>} />
      ))}</Rows></div>}
      <LimeButton onClick={() => setForm({ ...blank })} testId="coach-add">Add a coach</LimeButton>
      <Note>Players book lessons with them, and the court is held for each one.</Note>
      {form && (
        <Sheet title={form.id ? `Edit ${form.name}` : 'Add a coach'} onClose={() => setForm(null)} action={form.id ? 'Save' : 'Add coach'} onAction={save} busy={busy} testId="coach-sheet">
          <SheetLabel>Name</SheetLabel>
          <input className="input" value={form.name} onChange={e => set('name', e.target.value)} maxLength={60} placeholder="Sam Rivera" aria-label="Coach name" data-testid="coach-name" />
          <SheetLabel>What they teach</SheetLabel>
          <input className="input" value={form.focus} onChange={e => set('focus', e.target.value)} maxLength={80} placeholder="Beginners and juniors" aria-label="What they teach" data-testid="coach-focus" />
          {canPrice ? (<>
          <SheetLabel hint="leave a length blank if they don't offer it">Price</SheetLabel>
          <div className="grid grid-cols-3 gap-2">
            {(['p30', 'p60', 'p90'] as const).map(k => (
              <label key={k} className="text-[12px] font-bold" style={{ color: 'var(--text-muted)' }}>{k.slice(1)} min
                <input className="input mt-1" inputMode="decimal" value={form[k]} onChange={e => set(k, e.target.value.replace(/[^\d.]/g, ''))} placeholder="$" data-testid={`coach-${k}`} />
              </label>
            ))}
          </div>
          </>) : (
            <p className="text-[12.5px] mt-3" style={{ color: 'var(--text-muted)' }} data-testid="coach-price-note">The investor sets lesson prices. {form.id ? '' : 'Players see a new coach once it has a price.'}</p>
          )}
          <SheetLabel>Days</SheetLabel>
          <div className="flex flex-wrap gap-2">
            {DAY_KEYS.map(d => <Choice key={d} on={form.days.includes(d)} onClick={() => set('days', form.days.includes(d) ? form.days.filter(x => x !== d) : [...form.days, d])}>{DAY_NAMES[d]}</Choice>)}
          </div>
          <SheetLabel>Hours</SheetLabel>
          <div className="flex items-center gap-2">
            <select className="input" value={form.from} onChange={e => set('from', e.target.value)} aria-label="From">{TIME_CHOICES.map(t => <option key={t} value={t}>{t === '24:00' ? 'midnight' : fmtClock(t)}</option>)}</select>
            <span style={{ color: 'var(--text-muted)' }}>to</span>
            <select className="input" value={form.to} onChange={e => set('to', e.target.value)} aria-label="To">{TIME_CHOICES.map(t => <option key={t} value={t}>{t === '24:00' ? 'midnight' : fmtClock(t)}</option>)}</select>
          </div>
          {form.id && (
            <label className="flex items-center gap-2 mt-4 text-[13.5px] font-bold" style={{ color: 'var(--text-primary)' }}>
              <input type="checkbox" checked={form.active} onChange={e => set('active', e.target.checked)} /> Taking bookings
            </label>
          )}
        </Sheet>
      )}
    </Panel>
  )
}
