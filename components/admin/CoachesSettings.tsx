'use client'
// Club settings › Coaches: who teaches here, what, for how much, and when. Players book them under Lessons.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import Sheet, { Choice, SheetLabel } from '@/components/ui/Sheet'
import { DAY_KEYS, DAY_NAMES, TIME_CHOICES, type WeekHours } from '@/lib/venue-hours'
import { initials, type Coach } from '@/lib/lessons'
import { formatPrice, type CurrencyCode } from '@/lib/currency'

type Form = { id?: string; name: string; focus: string; p30: string; p60: string; p90: string; days: string[]; from: string; to: string; active: boolean }
const blank: Form = { name: '', focus: '', p30: '', p60: '', p90: '', days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'], from: '09:00', to: '18:00', active: true }
const formOf = (c: Coach): Form => {
  const on = DAY_KEYS.filter(d => c.hours?.[d])
  const first = on.length ? c.hours![on[0]]! : { open: '09:00', close: '18:00' }
  return { id: c.id, name: c.name, focus: c.focus ?? '', p30: c.price_30?.toString() ?? '', p60: c.price_60?.toString() ?? '', p90: c.price_90?.toString() ?? '', days: on, from: first.open, to: first.close, active: c.active }
}
const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const

// `canPrice` false: a manager. They add and change coaches but never see or set prices (the owner does).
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
  const money = (n: number | null) => (n == null ? null : formatPrice(n, currency).replace(/\.00$/, ''))
  return (
    <div className="rounded-[20px] p-5" style={card} data-testid="coaches-settings">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: 'var(--text-subtle)' }}>Coaches · lessons</span>
        <button type="button" onClick={() => setForm({ ...blank })} className="text-[12.5px] font-extrabold" style={{ color: 'var(--brand-primary-text)' }} data-testid="coach-add">+ Add a coach</button>
      </div>
      {coaches.length === 0
        ? <p className="text-[13px] mt-2" style={{ color: 'var(--text-muted)' }}>Add your coaches and players can book lessons with them. The court is held for each lesson.</p>
        : <div className="mt-2">{coaches.map(c => (
          <button key={c.id} type="button" onClick={() => setForm(formOf(c))} className="w-full flex items-center gap-3 py-2.5 text-left" style={{ borderTop: '1px solid var(--border)', opacity: c.active ? 1 : 0.55 }} data-testid="coach-row">
            <span className="shrink-0 w-9 h-9 rounded-full grid place-items-center text-[12px] font-black" style={{ background: '#d4f53c', color: '#17240a' }}>{initials(c.name)}</span>
            <span className="min-w-0 flex-1"><span className="block text-[14px] font-bold" style={{ color: 'var(--text-primary)' }}>{c.name}{c.active ? '' : ' · off'}</span>
              <span className="block text-[12px] truncate" style={{ color: 'var(--text-muted)' }}>{[c.focus, c.price_30 == null && c.price_60 == null && c.price_90 == null ? 'Waiting for the owner to set a price' : canPrice ? [money(c.price_30) && `30 min ${money(c.price_30)}`, money(c.price_60) && `60 min ${money(c.price_60)}`, money(c.price_90) && `90 min ${money(c.price_90)}`].filter(Boolean).join(' · ') : null].filter(Boolean).join(' · ')}</span></span>
            <span aria-hidden style={{ color: 'var(--text-subtle)' }}>›</span>
          </button>
        ))}</div>}
      {form && (
        <Sheet label="Coaches" title={form.id ? `Edit ${form.name}` : 'Add a coach'} onClose={() => setForm(null)} action={form.id ? 'Save' : 'Add coach'} onAction={save} busy={busy} testId="coach-sheet">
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
            <p className="text-[12.5px] mt-3" style={{ color: 'var(--text-muted)' }} data-testid="coach-price-note">The owner sets lesson prices. {form.id ? '' : 'Players see a new coach once it has a price.'}</p>
          )}
          <SheetLabel>Days</SheetLabel>
          <div className="flex flex-wrap gap-2">
            {DAY_KEYS.map(d => <Choice key={d} on={form.days.includes(d)} onClick={() => set('days', form.days.includes(d) ? form.days.filter(x => x !== d) : [...form.days, d])}>{DAY_NAMES[d]}</Choice>)}
          </div>
          <SheetLabel>Hours</SheetLabel>
          <div className="flex items-center gap-2">
            <select className="input" value={form.from} onChange={e => set('from', e.target.value)} aria-label="From">{TIME_CHOICES.map(t => <option key={t}>{t}</option>)}</select>
            <span style={{ color: 'var(--text-muted)' }}>to</span>
            <select className="input" value={form.to} onChange={e => set('to', e.target.value)} aria-label="To">{TIME_CHOICES.map(t => <option key={t}>{t}</option>)}</select>
          </div>
          {form.id && (
            <label className="flex items-center gap-2 mt-4 text-[13.5px] font-bold" style={{ color: 'var(--text-primary)' }}>
              <input type="checkbox" checked={form.active} onChange={e => set('active', e.target.checked)} /> Taking bookings
            </label>
          )}
        </Sheet>
      )}
    </div>
  )
}
