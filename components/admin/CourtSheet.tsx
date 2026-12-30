'use client'
// One court: its prices, name, indoor or outdoor, open or closed. Or a new one, starting from the first court's prices.
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import Sheet, { Choice, SheetLabel } from '@/components/ui/Sheet'
import Toggle from '@/components/ui/Toggle'
import { save, saveFor } from '@/lib/save'
import { ask } from '@/components/ui/AskHost'
import type { CourtRow } from '@/lib/courts-page-server'

const box = { background: 'var(--bg-base)', border: '1px solid var(--border)' } as const
const KINDS = ['Glass-backed', 'Open-sided', 'Doubles', 'Singles'], STEP = 5

function Price({ label, sign, value, onChange, from, placeholder, testId }: { label: string; sign: string; value: string; onChange: (v: string) => void; /** Where + starts when it's empty. */ from: number; placeholder?: string; testId: string }) {
  const by = (n: number) => onChange(Math.max(1, (value === '' ? from : Number(value) || 0) + n).toFixed(2))
  const step = (n: number, t: string) => <button type="button" onClick={() => by(n)} aria-label={`${label}: ${n > 0 ? 'more' : 'less'}`} className="shrink-0 rounded-[11px] grid place-items-center text-[20px] font-bold" style={{ width: 34, height: 40, background: 'var(--bg-raised)', color: 'var(--text-primary)' }}>{t}</button>
  return (
    <div className="rounded-[16px] p-2.5 min-w-0" style={box}>
      <span className="block text-[12.5px] mb-1 px-0.5" style={{ color: 'var(--text-muted)' }}>{label}</span>
      <div className="flex items-center gap-1">
        {step(-STEP, '−')}
        <label className="flex-1 min-w-0 flex items-baseline justify-center font-black" style={{ color: 'var(--text-primary)', fontSize: value.length > 6 ? 15 : 17.5, letterSpacing: '-0.02em' }}>
          {value !== '' && <span>{sign}</span>}
          <input inputMode="decimal" value={value} placeholder={placeholder} aria-label={`${label}, price`} data-testid={testId} onChange={e => onChange(e.target.value.replace(/[^0-9.]/g, '').slice(0, 7))} onBlur={() => { if (Number(value) > 0) onChange(Number(value).toFixed(2)) }}
            className="bg-transparent outline-none font-black min-w-0 placeholder:text-[13px] placeholder:font-bold" style={{ width: value === '' ? '100%' : `${Math.max(1, value.length) + 0.4}ch`, textAlign: value === '' ? 'center' : 'left', color: 'inherit' }} />
        </label>
        {step(STEP, '+')}
      </div>
    </div>
  )
}

export default function CourtSheet({ court, courts, venueSlug, sign, manager, onClose }: { court: CourtRow | null; courts: CourtRow[]; venueSlug: string; sign: string; /** Their price changes send the investor a note. */ manager: boolean; onClose: () => void }) {
  const router = useRouter(), first = courts.find(c => c.isActive) ?? courts[0] ?? null, like = court ?? first
  const nextName = () => { const have = new Set(courts.map(c => c.name.toLowerCase())); let n = courts.length + 1; while (have.has(`court ${n}`)) n++; return `Court ${n}` }
  const [name, setName] = useState(court?.name ?? nextName()), [naming, setNaming] = useState(!court)
  const [price, setPrice] = useState(like ? Number(like.price).toFixed(2) : ''), [peak, setPeak] = useState(like?.peak != null ? Number(like.peak).toFixed(2) : ''), [every, setEvery] = useState(false)
  const [indoor, setIndoor] = useState(like?.isIndoor ?? true), [active, setActive] = useState(court?.isActive ?? true), [kind, setKind] = useState(like?.type ?? 'Glass-backed'), [about, setAbout] = useState(court?.about ?? ''), [more, setMore] = useState(false), [busy, setBusy] = useState(false)
  const p = Number(price), k = peak === '' ? null : Number(peak)
  const why = !name.trim() ? 'Give the court a name' : !(p > 0) ? 'Set a price per hour' : k !== null && !(k > 0) ? 'Check the peak price' : undefined
  const changed = court ? { ...(name.trim() !== court.name ? { name: name.trim() } : {}), ...(p !== court.price || k !== court.peak || every ? { pricePerHour: p, pricePerHourPeak: k } : {}), ...(every ? { everyCourt: true } : {}), ...(indoor !== court.isIndoor ? { isIndoor: indoor } : {}), ...(active !== court.isActive ? { isActive: active } : {}), ...(kind !== court.type ? { type: kind } : {}), ...(about.trim() !== (court.about ?? '') ? { description: about.trim() } : {}) } : {}
  const go = async () => {
    if (court && !Object.keys(changed).length) { onClose(); return }
    setBusy(true)
    let edit = court ? await saveFor('/api/admin/courts/edit', { courtId: court.id, ...changed }) : null
    // Down for a tournament or league: their call.
    if (edit?.d.confirm) {
      if (!(await ask({ title: `Close ${court!.name} anyway?`, body: `${edit.error} Its games there will need another court.`, action: 'Close court', keep: 'Keep it open' }))) { setBusy(false); return }
      edit = await saveFor('/api/admin/courts/edit', { courtId: court!.id, ...changed, anyway: true })
    }
    const error = edit ? edit.error : await save('/api/admin/courts', { venueSlug, courts: [{ name: name.trim(), type: kind, isIndoor: indoor, pricePerHour: p, pricePerHourPeak: k }] })
    setBusy(false)
    if (error) { toast.error(error, { duration: 6000 }); return }
    toast.success(!court ? `${name.trim()} added` : active !== court.isActive ? (active ? `${name.trim()} is open again` : `${name.trim()} closed`) : every ? 'Every court has these prices' : `${name.trim()} saved`)
    router.refresh(); onClose()
  }
  return (
    <Sheet title={court ? court.name : 'Add a court'} onClose={onClose} testId="court-sheet" busy={busy} action={busy ? 'Saving…' : court ? 'Save court' : `Add ${name.trim() || 'court'}`} onAction={go} why={why}
      sub={court && !naming ? <button type="button" onClick={() => setNaming(true)} data-testid="court-rename" className="text-[14px] font-extrabold" style={{ minHeight: 32, color: 'var(--label-blue)' }}>Rename</button> : court ? undefined : 'Players can book it as soon as you add it.'}>
      {naming && <><SheetLabel>Name</SheetLabel><input type="text" className="input" maxLength={40} value={name} onChange={e => setName(e.target.value)} data-testid="court-name" aria-label="Court name" /></>}
      <div className="grid grid-cols-2 gap-2 mt-3">
        <Price label="Off-peak, an hour" sign={sign} value={price} onChange={setPrice} from={0} placeholder="Price" testId="court-price" />
        <Price label="Peak, an hour" sign={sign} value={peak} onChange={setPeak} from={p || 0} placeholder="Same" testId="court-peak" />
      </div>
      <p className="text-[12.5px] mt-1.5 px-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>Peak is 5 to 9 pm on weekdays, and all weekend. Leave it empty to charge the same all day.{manager && ' The investor gets a note when a price changes.'}</p>
      {court && courts.length > 1 && (
        <button type="button" role="checkbox" aria-checked={every} onClick={() => setEvery(v => !v)} data-testid="court-every" className="flex items-center gap-3 w-full text-left text-[14.5px] font-bold mt-1.5" style={{ minHeight: 46, color: 'var(--text-primary)' }}>
          <span aria-hidden className="shrink-0 grid place-items-center rounded-[8px] text-[14px] font-black" style={{ width: 26, height: 26, ...(every ? { background: '#d4f53c', color: '#17240a' } : { border: '2px solid var(--text-subtle)' }) }}>{every ? '✓' : ''}</span>Use these prices for all {courts.length} courts
        </button>
      )}
      <div className="flex gap-1 rounded-[14px] p-1 mt-2" style={{ background: 'var(--bg-base)' }} role="radiogroup" aria-label="Indoor or outdoor">
        {([[true, 'Indoor'], [false, 'Outdoor']] as const).map(([v, t]) => <button key={t} type="button" role="radio" aria-checked={indoor === v} data-on={indoor === v ? 'true' : undefined} onClick={() => setIndoor(v)} data-testid={`court-${t.toLowerCase()}`} className="wh-seg flex-1 rounded-[11px] text-[14px] font-bold" style={{ minHeight: 40, color: indoor === v ? undefined : 'var(--text-muted)' }}>{t}</button>)}
      </div>
      {court && (
        <div className="flex items-center justify-between gap-3 mt-3 px-0.5">
          <span><span className="block text-[15px] font-extrabold" style={{ color: 'var(--text-primary)' }}>Open for booking</span><span className="block text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{active ? 'Turn off for repairs' : 'Players can’t see or book it'}</span></span>
          <Toggle on={active} label="Open for booking" onClick={() => setActive(a => !a)} />
        </div>
      )}
      {more ? <>
        <SheetLabel>Kind of court</SheetLabel>
        <div className="flex flex-wrap gap-2">{Array.from(new Set([...KINDS, kind])).map(t => <Choice key={t} on={kind === t} onClick={() => setKind(t)}>{t}</Choice>)}</div>
        {court && <><SheetLabel hint="(players see it when they pick a court)">A line about it</SheetLabel><input type="text" className="input" maxLength={120} placeholder="Premium indoor glass court" value={about} onChange={e => setAbout(e.target.value)} data-testid="court-about" aria-label="A line about this court" /></>}
      </> : null}
      <div className="flex flex-wrap gap-x-6 mt-1 text-[14px] font-extrabold" style={{ color: 'var(--label-blue)' }}>
        {court?.isActive && <Link href={`/admin?tab=board&venue=${encodeURIComponent(venueSlug)}&block=${court.id}`} className="inline-flex items-center" style={{ minHeight: 40 }} data-testid="court-block">Block a time ›</Link>}
        {!more && <button type="button" onClick={() => setMore(true)} style={{ minHeight: 40 }} data-testid="court-more">More about this court ›</button>}
      </div>
    </Sheet>
  )
}
