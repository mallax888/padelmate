'use client'
// Set up a league once (lib/leagues-server.ts createLeague).
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { slotsOf, DAYS } from '@/lib/leagues'

type Court = { id: string; name: string; venue_slug: string }
const CARD: React.CSSProperties = { background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 18 }
const LABEL = 'text-[11px] font-black uppercase mb-2 block'
const TIMES = Array.from({ length: 33 }, (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`) // 06:00 - 22:00
const pretty = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}` }

function Chip({ on, onClick, children, testId }: { on: boolean; onClick: () => void; children: React.ReactNode; testId?: string }) {
  return (
    <button type="button" onClick={onClick} data-testid={testId} aria-pressed={on} className="rounded-full px-3.5 text-[13.5px] font-extrabold"
      style={{ minHeight: 40, background: on ? 'var(--brand-primary)' : 'var(--bg-raised)', color: on ? '#fff' : 'var(--text-primary)', border: `1px solid ${on ? 'var(--brand-primary)' : 'var(--border)'}` }}>{children}</button>
  )
}

export default function NewLeagueForm({ clubs, courts, defaultClub, today }: { clubs: { slug: string; name: string }[]; courts: Court[]; defaultClub: string; today: string }) {
  const router = useRouter()
  const [club, setClub] = useState(defaultClub)
  const [name, setName] = useState('')
  const [night, setNight] = useState(4)
  const [startTime, setStart] = useState('18:00')
  const [endTime, setEnd] = useState('21:00')
  const [matchMinutes, setMinutes] = useState(90)
  const [startsOn, setStartsOn] = useState(today)
  const clubCourts = courts.filter(c => c.venue_slug === club)
  const [picked, setPicked] = useState<string[]>(() => courts.filter(c => c.venue_slug === defaultClub).slice(0, 2).map(c => c.id))
  const [size, setSize] = useState(6)
  const [entry, setEntry] = useState('0')
  const [busy, setBusy] = useState(false)

  const slots = useMemo(() => (endTime > startTime ? slotsOf(startTime, endTime, matchMinutes) : []), [startTime, endTime, matchMinutes])
  const room = slots.length * picked.length
  const perNight = Math.floor(size / 2)
  const divisionsFit = perNight ? Math.floor(room / perNight) : 0

  if (!clubs.length) return <p className="text-sm" style={{ color: 'var(--text-muted)' }}>You don't look after a club yet.</p>

  const save = async () => {
    setBusy(true)
    const res = await fetch('/api/leagues', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: club, name, night, startTime, endTime, matchMinutes, startsOn, divisionSize: size, entry: Number(entry || 0), courtIds: picked }) }).catch(() => null)
    const d = await res?.json().catch(() => ({}))
    setBusy(false)
    if (!res?.ok) { toast.error(d?.error ?? 'Could not save. Try again.'); return }
    toast.success('League set up. Sign-ups are open.')
    router.push(`/leagues/${d.id}`)
  }

  return (
    <div className="flex flex-col gap-3" data-testid="new-league-form">
      <div className="p-4" style={CARD}>
        {clubs.length > 1 && (
          <label className="block mb-4"><span className={LABEL} style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>Club</span>
            <select className="input w-full" value={club} onChange={e => { setClub(e.target.value); setPicked(courts.filter(c => c.venue_slug === e.target.value).slice(0, 2).map(c => c.id)) }}>
              {clubs.map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select></label>
        )}
        <label className="block"><span className={LABEL} style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>Name</span>
          <input className="input w-full" value={name} maxLength={60} placeholder="Summer Social League" onChange={e => setName(e.target.value)} data-testid="league-name" /></label>
      </div>

      <div className="p-4" style={CARD}>
        <span className={LABEL} style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>Night</span>
        <div className="flex flex-wrap gap-2">{[1, 2, 3, 4, 5, 6, 0].map(d => <Chip key={d} on={night === d} onClick={() => setNight(d)} testId={`league-night-${d}`}>{DAYS[d].slice(0, 3)}</Chip>)}</div>
        <div className="grid grid-cols-2 gap-3 mt-4">
          <label><span className={LABEL} style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>From</span>
            <select className="input w-full" value={startTime} onChange={e => setStart(e.target.value)} data-testid="league-from">{TIMES.map(t => <option key={t} value={t}>{pretty(t)}</option>)}</select></label>
          <label><span className={LABEL} style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>To</span>
            <select className="input w-full" value={endTime} onChange={e => setEnd(e.target.value)} data-testid="league-to">{TIMES.map(t => <option key={t} value={t}>{pretty(t)}</option>)}</select></label>
        </div>
        <span className={LABEL + ' mt-4'} style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>Each match</span>
        <div className="flex gap-2">{[60, 90, 120].map(m => <Chip key={m} on={matchMinutes === m} onClick={() => setMinutes(m)}>{m} min</Chip>)}</div>
        <label className="block mt-4"><span className={LABEL} style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>Starts</span>
          <input type="date" className="input w-full" min={today} value={startsOn} onChange={e => setStartsOn(e.target.value)} data-testid="league-starts" /></label>
      </div>

      <div className="p-4" style={CARD}>
        <span className={LABEL} style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>Courts</span>
        <div className="flex flex-wrap gap-2">{clubCourts.map(c => <Chip key={c.id} on={picked.includes(c.id)} onClick={() => setPicked(p => p.includes(c.id) ? p.filter(x => x !== c.id) : [...p, c.id])} testId="league-court">{c.name}</Chip>)}</div>
        <div className="grid grid-cols-2 gap-3 mt-4">
          <label><span className={LABEL} style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>Pairs per division</span>
            <select className="input w-full" value={size} onChange={e => setSize(Number(e.target.value))}>{[3, 4, 5, 6, 7, 8, 10, 12].map(n => <option key={n} value={n}>{n} pairs</option>)}</select></label>
          <label><span className={LABEL} style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>Entry per pair ($)</span>
            <input className="input w-full" inputMode="decimal" value={entry} onChange={e => setEntry(e.target.value.replace(/[^0-9.]/g, ''))} data-testid="league-entry" /></label>
        </div>
        <p className="text-[13px] mt-3 rounded-xl px-3 py-2.5" style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }} data-testid="league-room">
          {room
            ? <>Each night: <b style={{ color: 'var(--text-primary)' }}>{slots.length} {slots.length === 1 ? 'time' : 'times'} × {picked.length} {picked.length === 1 ? 'court' : 'courts'} = {room} matches</b>, enough for {divisionsFit} {divisionsFit === 1 ? 'division' : 'divisions'} of {size}. Each pair plays {size % 2 ? size : size - 1} matches.</>
            : 'Pick at least one court and a time long enough for a match.'}
        </p>
      </div>

      {/* Grey until there's a name and room for matches (a faded lime reads as olive on dark). */}
      <button type="button" className="btn-main btn-main-lime" disabled={busy || !name.trim() || !room} onClick={save} data-testid="league-save"
        style={{ borderRadius: 999, ...(!name.trim() || !room ? { background: 'var(--bg-raised)', color: 'var(--text-muted)', borderColor: 'var(--border)', opacity: 1 } : {}) }}>
        {busy ? 'Saving…' : 'Open sign-ups'}
      </button>
    </div>
  )
}
