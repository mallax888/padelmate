'use client'
// Set up a league once (lib/leagues-server.ts createLeague).
import { whyNot } from '@/lib/why'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { slotsOf, DAYS } from '@/lib/leagues'

type Court = { id: string; name: string; venue_slug: string }
const CARD: React.CSSProperties = { background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 18 }
const LABEL = 'text-[12.5px] font-black mb-2 block'
const TIMES = Array.from({ length: 33 }, (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`) // 06:00 - 22:00
const pretty = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}` }

function Chip({ on, onClick, children, testId }: { on: boolean; onClick: () => void; children: React.ReactNode; testId?: string }) {
  return (
    <button type="button" onClick={onClick} data-testid={testId} aria-pressed={on} className="rounded-full px-3.5 text-[13.5px] font-extrabold whitespace-nowrap"
      style={{ minHeight: 40, background: on ? 'var(--lime)' : 'var(--bg-raised)', color: on ? '#0b1220' : 'var(--text-primary)', border: `1px solid ${on ? 'var(--lime)' : 'var(--border)'}` }}>{children}</button>
  )
}

const KEY: React.CSSProperties = { color: 'var(--text-muted)' }
const WINDOWS = [['18:00', '21:00'], ['19:00', '22:00'], ['17:00', '20:00']] as const
const initials = (n: string) => n.replace(/^Pacific Padel\s+/i, 'P ').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase()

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
  const [custom, setCustom] = useState(false)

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

  const clubName = clubs.find(c => c.slug === club)?.name ?? ''
  const preset = WINDOWS.some(([a, b]) => a === startTime && b === endTime)
  const showTimes = custom || !preset

  return (
    <div className="flex flex-col gap-4" data-testid="new-league-form">
      <div className="flex items-center gap-3 p-3" style={CARD}>
        <span aria-hidden className="grid place-items-center rounded-full shrink-0 text-[14px] font-black text-white" style={{ width: 44, height: 44, background: 'linear-gradient(135deg,#0ea5e9,#2563eb)' }}>{initials(clubName)}</span>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-black truncate" style={{ color: 'var(--text-primary)' }}>{clubName}</div>
          <div className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>Where the league is played</div>
        </div>
        {clubs.length > 1 && (
          <label className="relative text-[12.5px] font-extrabold shrink-0" style={{ color: 'var(--link-change, var(--brand-primary-text))' }}>Change
            <select aria-label="Club" className="absolute inset-0 opacity-0 cursor-pointer" value={club} onChange={e => { setClub(e.target.value); setPicked(courts.filter(c => c.venue_slug === e.target.value).slice(0, 2).map(c => c.id)) }}>
              {clubs.map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select></label>
        )}
      </div>

      <label className="block px-4 py-3" style={CARD}><span className={LABEL} style={KEY}>Name</span>
        <input className="w-full bg-transparent text-[17px] font-extrabold outline-none" style={{ color: 'var(--text-primary)' }} value={name} maxLength={60} placeholder="Summer Social League" onChange={e => setName(e.target.value)} data-testid="league-name" /></label>

      <div>
        <span className={LABEL} style={KEY}>Night</span>
        <div className="grid grid-cols-7 gap-1.5">{[1, 2, 3, 4, 5, 6, 0].map(d => (
          <button key={d} type="button" aria-pressed={night === d} aria-label={DAYS[d]} onClick={() => setNight(d)} data-testid={`league-night-${d}`}
            className="rounded-xl py-2.5 text-[13px] font-black" style={{ background: night === d ? 'var(--lime)' : 'var(--bg-raised)', color: night === d ? '#0b1220' : 'var(--text-primary)', border: `1px solid ${night === d ? 'var(--lime)' : 'var(--border)'}` }}>{DAYS[d].slice(0, 3)}</button>
        ))}</div>
      </div>

      <div>
        <span className={LABEL} style={KEY}>Time</span>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
          {WINDOWS.map(([a, b]) => <Chip key={a} on={!showTimes && startTime === a && endTime === b} onClick={() => { setStart(a); setEnd(b); setCustom(false) }} testId={`league-window-${a}`}>{pretty(a).replace(/ (am|pm)$/, '')}–{pretty(b)}</Chip>)}
          <Chip on={showTimes} onClick={() => setCustom(true)} testId="league-window-custom">Custom</Chip>
        </div>
        {showTimes && (
          <div className="grid grid-cols-2 gap-3 mt-3">
            <label><span className={LABEL} style={KEY}>From</span>
              <select className="input w-full" value={startTime} onChange={e => setStart(e.target.value)} data-testid="league-from">{TIMES.map(t => <option key={t} value={t}>{pretty(t)}</option>)}</select></label>
            <label><span className={LABEL} style={KEY}>To</span>
              <select className="input w-full" value={endTime} onChange={e => setEnd(e.target.value)} data-testid="league-to">{TIMES.map(t => <option key={t} value={t}>{pretty(t)}</option>)}</select></label>
          </div>
        )}
      </div>

      <div>
        <span className={LABEL} style={KEY}>Each match</span>
        <div className="flex flex-wrap gap-2">{[60, 90, 120].map(m => <Chip key={m} on={matchMinutes === m} onClick={() => setMinutes(m)}>{m} min</Chip>)}</div>
      </div>

      <div>
        <span className={LABEL} style={KEY}>Courts</span>
        <div className={`grid gap-2 sm:flex sm:flex-wrap ${clubCourts.length % 3 === 1 && clubCourts.length > 1 ? 'grid-cols-2' : 'grid-cols-3'}`}>{clubCourts.map(c => <Chip key={c.id} on={picked.includes(c.id)} onClick={() => setPicked(p => p.includes(c.id) ? p.filter(x => x !== c.id) : [...p, c.id])} testId="league-court">{c.name}</Chip>)}</div>
      </div>

      <div>
        <span className={LABEL} style={KEY}>Pairs per division</span>
        <div className="flex flex-wrap gap-2">{[4, 5, 6, 8, 10, 12].map(n => <Chip key={n} on={size === n} onClick={() => setSize(n)} testId={`league-size-${n}`}>{n}</Chip>)}</div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <label className="block px-3.5 py-2.5 min-w-0" style={CARD}><span className={LABEL + ' !mb-1'} style={KEY}>Starts</span>
          <input type="date" className="w-full min-w-0 bg-transparent text-[15px] font-black outline-none" style={{ color: 'var(--text-primary)', WebkitAppearance: 'none' }} min={today} value={startsOn} onChange={e => setStartsOn(e.target.value)} data-testid="league-starts" /></label>
        <label className="block px-3.5 py-2.5 min-w-0" style={CARD}><span className={LABEL + ' !mb-1'} style={KEY}>Entry / pair</span>
          <span className="flex items-center gap-0.5 text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>$<input className="w-full min-w-0 bg-transparent outline-none" inputMode="decimal" value={entry} onChange={e => setEntry(e.target.value.replace(/[^0-9.]/g, ''))} data-testid="league-entry" /></span></label>
      </div>

      <div className="rounded-[18px] p-4 text-white" style={{ background: 'linear-gradient(160deg,#2457c5,#163a8a)' }} data-testid="league-summary">
        <div className="grid grid-cols-3 text-center">
          {[[room, room === 1 ? 'match a night' : 'matches a night'], [size, 'pairs per division'], [Math.max(0, size - 1), 'matches each']].map(([n, l]) => (
            <div key={String(l)}><div className="text-[26px] font-black leading-none">{n}</div><div className="text-[11px] font-bold mt-1" style={{ opacity: 0.8 }}>{l}</div></div>
          ))}
        </div>
        <p className="text-[12.5px] mt-3 text-center" style={{ opacity: 0.85 }} data-testid="league-room">
          {room
            ? <>Each night: {slots.length} {slots.length === 1 ? 'time' : 'times'} × {picked.length} {picked.length === 1 ? 'court' : 'courts'} = {room} matches, enough for {divisionsFit} {divisionsFit === 1 ? 'division' : 'divisions'}</>
            : 'Pick at least one court and a time long enough for a match.'}
        </p>
      </div>

      {/* Grey until there's a name and room for matches (a faded lime reads as olive on dark). */}
      <button type="button" className="btn-main btn-main-lime aria-disabled:!opacity-100" {...whyNot(!busy && (!name.trim() ? 'Give the league a name first' : !room && 'Pick at least one court and a time long enough for a match'), save)} disabled={busy} data-testid="league-save"
        style={{ borderRadius: 999, ...(!name.trim() || !room ? { background: 'var(--bg-raised)', color: 'var(--text-muted)', borderColor: 'var(--border)', opacity: 1 } : {}) }}>
        {busy ? 'Saving…' : 'Open sign-ups'}
      </button>
    </div>
  )
}
