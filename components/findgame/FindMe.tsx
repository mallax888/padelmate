'use client'

// Find me a game: tap when you're free, pick your clubs and friendly or competitive, and we look. While we look, a
// calm "We're on it" screen; the moment a game is found it opens.
import { whyNot } from '@/lib/why'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ask } from '@/components/ui/AskHost'
import toast from 'react-hot-toast'
import { PARTS, PART_LABEL, PART_WINDOW, GAME_MINUTES, MIN_LEAD_MINUTES, type Part, type Kind, type Slot } from '@/lib/find-game'

type Club = { slug: string; name: string; km: number | null; place: string; tint: string; city?: string; near?: boolean; inCountry?: boolean }
type YourArea = { country: string | null; city: string | null }
type Mine =
  | { state: 'none' }
  | { state: 'looking'; slots: Slot[]; labels: string[]; venues: string[]; kind: Kind; level: number; others: number }
  | { state: 'offered'; matchId: string }

const addDays = (date: string, n: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const dayShort = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-NZ', { weekday: 'short', timeZone: 'UTC' }).toUpperCase()
const dayNum = (date: string) => Number(date.slice(8, 10))
const toMin = (t: string) => parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3, 5), 10)
const CLUB_TINTS = ['#7c4dff', '#10a37f', '#e5482c', '#f5b400', '#2f70cc']
const shortName = (n: string) => n.replace(/^Pacific Padel /, '')
const CHIPS = 4 // how many nearby clubs show as chips before "More clubs"

export default function FindMe({ today, nowMinutes, clubs: rawClubs, home, level, area = { country: null, city: null } }: { today: string; nowMinutes: number; clubs: Omit<Club, 'tint'>[]; home: string | null; level: number | null; area?: YourArea }) {
  // Clubs come nearest first (from the home club). Each keeps one colour wherever it shows.
  const clubs = useMemo<Club[]>(() => rawClubs.map((c, i) => ({ ...c, tint: CLUB_TINTS[i % CLUB_TINTS.length] })), [rawClubs])
  const router = useRouter()
  const [mine, setMine] = useState<Mine | null>(null)
  const [editing, setEditing] = useState(false)
  const [week, setWeek] = useState<0 | 1>(0)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [venues, setVenues] = useState<string[]>(home && clubs.some(c => c.slug === home) ? [home] : clubs.slice(0, 1).map(c => c.slug))
  const [kind, setKind] = useState<Kind>('friendly')
  const [busy, setBusy] = useState(false)
  const [sheet, setSheet] = useState(false)
  const homeClub = clubs.find(c => c.slug === home) ?? null
  // Chips: the nearest few, plus any club picked from "More clubs" so you can see it.
  const chipClubs = clubs.filter(c => c.inCountry !== false).filter((c, i) => i < CHIPS || venues.includes(c.slug)).concat(clubs.filter(c => c.inCountry === false && venues.includes(c.slug)))
  const toggleClub = (slug: string) => setVenues(v => v.includes(slug) ? v.filter(x => x !== slug) : [...v, slug])

  const load = useCallback(async () => {
    const r = await fetch('/api/find-game', { cache: 'no-store' }).then(x => x.json()).catch(() => null)
    if (!r) return
    if (r.state === 'offered') { router.replace(`/find-a-game/match/${r.matchId}`); return }
    setMine(r)
  }, [router])
  useEffect(() => { load() }, [load])
  // While looking, check now and then: the moment a game is found, it opens.
  useEffect(() => {
    if (mine?.state !== 'looking' || editing) return
    const t = setInterval(load, 20_000)
    return () => clearInterval(t)
  }, [mine, editing, load])

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(today, week * 7 + i)), [today, week])
  const usable = (date: string, part: Part) => date !== today || toMin(PART_WINDOW[part].to) - GAME_MINUTES >= nowMinutes + MIN_LEAD_MINUTES
  const key = (date: string, part: Part) => `${date}|${part}`
  const toggle = (date: string, part: Part) => {
    if (!usable(date, part)) return
    setPicked(p => { const n = new Set(p); const k = key(date, part); if (n.has(k)) n.delete(k); else n.add(k); return n })
  }
  const startEditing = () => {
    if (mine?.state === 'looking') {
      setPicked(new Set(mine.slots.map(s => key(s.date, s.part))))
      setVenues(mine.venues.filter(v => clubs.some(c => c.slug === v)))
      setKind(mine.kind)
    }
    setEditing(true)
  }
  const save = async () => {
    setBusy(true)
    const slots = Array.from(picked).map(k => { const [date, part] = k.split('|'); return { date, part } })
    const r = await fetch('/api/find-game', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'save', slots, venues, kind }) }).then(x => x.json()).catch(() => ({ error: 'Something went wrong. Please try again.' }))
    setBusy(false)
    if (r.error) { toast.error(r.error); return }
    setEditing(false)
    if (r.mine?.state === 'offered') { router.replace(`/find-a-game/match/${r.mine.matchId}`); return }
    setMine(r.mine)
    window.scrollTo({ top: 0 })
  }
  const stop = async () => {
    if (!(await ask({ label: 'Find me a game', title: 'Stop looking for a game?', body: 'You can start again any time.', action: 'Stop looking', keep: 'Keep looking' }))) return
    await fetch('/api/find-game', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'stop' }) })
    setMine({ state: 'none' }); setPicked(new Set())
    toast.success('Stopped looking. Come back any time.')
  }

  if (!mine) return <div className="py-16 text-center text-[14px]" style={{ color: 'var(--text-muted)' }}>One moment…</div>

  // ---- We're on it ----
  if (mine.state === 'looking' && !editing) return (
    <div className="max-w-[480px] mx-auto text-center pb-6" data-testid="fmg-looking">
      <style dangerouslySetInnerHTML={{ __html: `@keyframes fmg-ring { 0% { transform: scale(.75); opacity: .9 } 100% { transform: scale(1.35); opacity: 0 } }
        .fmg-ring { animation: fmg-ring 2.4s ease-out infinite } .fmg-ring.b { animation-delay: 1.2s }
        @media (prefers-reduced-motion: reduce) { .fmg-ring { animation: none; opacity: .4 } }` }} />
      <div className="text-[24px] font-black mt-2" style={{ color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>We&apos;re on it</div>
      <p className="text-[14px] mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>Looking for three players at your level.<br />We&apos;ll let you know as soon as it&apos;s ready.</p>
      <div className="relative mx-auto my-6 flex items-center justify-center" style={{ width: 150, height: 150 }} aria-hidden>
        <span className="fmg-ring absolute inset-0 rounded-full" style={{ border: '2px solid rgba(212,245,60,.55)' }} />
        <span className="fmg-ring b absolute inset-0 rounded-full" style={{ border: '2px solid rgba(212,245,60,.55)' }} />
        <span className="rounded-full" style={{ width: 58, height: 58, background: 'radial-gradient(circle at 35% 30%, #f0ff8a 0%, #d4f53c 45%, #9fc21a 100%)', boxShadow: '0 0 40px rgba(212,245,60,.55)' }} />
      </div>
      <div className="rounded-[18px] p-4" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }} data-testid="fmg-others">
        {mine.others > 0 ? <>
          <div className="text-[28px] font-black" style={{ color: 'var(--text-primary)' }}>{mine.others}</div>
          <div className="text-[13px]" style={{ color: 'var(--text-muted)' }}>{mine.others === 1 ? 'player at your level is' : 'players at your level are'} free at the same times</div>
        </> : <div className="text-[13.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>You&apos;re one of the first to look at these times. Ticking a few more makes a game come together sooner.</div>}
      </div>
      <div className="text-left text-[11px] font-extrabold uppercase mt-5 mb-2" style={{ letterSpacing: '0.12em', color: 'var(--text-muted)' }}>Your times</div>
      <div className="flex flex-wrap gap-1.5 text-left">
        {mine.labels.map(l => <span key={l} className="rounded-full px-3 py-1.5 text-[12.5px] font-bold" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>{l}</span>)}
      </div>
      <button type="button" onClick={startEditing} data-testid="fmg-change" className="w-full rounded-[14px] mt-6 text-[14.5px] font-extrabold" style={{ minHeight: 48, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>Change my times</button>
      <button type="button" onClick={stop} data-testid="fmg-stop" className="mt-3 text-[13.5px] font-bold" style={{ color: 'var(--text-muted)' }}>Stop looking</button>
    </div>
  )

  // ---- Tap when you're free ----
  const count = picked.size
  const ready = !busy && count > 0 && venues.length > 0
  return (
    <div className="max-w-[480px] mx-auto pb-28 md:pb-6 lg:max-w-none" data-testid="fmg-form">
      <h1 className="page-title">Find me a game</h1>
      <p className="text-[14px] mt-0.5" style={{ color: 'var(--text-muted)' }}>Tap when you&apos;re free. We&apos;ll find three players at your level.</p>

      {/* A computer: when on the left, where and what kind of game on the right, with the button under them. */}
      <div className="lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-x-10 lg:items-start">
      <div>
      <div className="flex items-center justify-between mt-5 mb-2.5">
        <span className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: 'var(--text-muted)' }}>When are you free?</span>
        <div className="flex rounded-full p-[3px]" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)' }} role="tablist">
          {(['This week', 'Next'] as const).map((l, i) => (
            <button key={l} type="button" role="tab" aria-selected={week === i} onClick={() => setWeek(i as 0 | 1)} data-testid={`fmg-week-${i}`}
              className="rounded-full px-3 py-1 text-[12px] font-extrabold" style={week === i ? { background: 'var(--bg-surface)', color: 'var(--text-primary)', boxShadow: '0 1px 4px rgba(0,0,0,.2)' } : { color: 'var(--text-muted)' }}>{l}</button>
          ))}
        </div>
      </div>
      <div className="grid gap-1.5 lg:gap-2 items-center lg:[--fmg-h:52px]" style={{ gridTemplateColumns: '50px repeat(3, 1fr)' }} data-testid="fmg-grid">
        <span />
        {PARTS.map(p => <span key={p} className="text-center text-[11.5px] font-extrabold" style={{ color: 'var(--text-muted)' }}>{PART_LABEL[p]}</span>)}
        {days.map(d => {
          const isToday = d === today
          return [
            <div key={d} className="flex flex-col items-center justify-center rounded-[11px] leading-none" style={{ height: 'var(--fmg-h, 40px)', background: isToday ? 'var(--lime)' : 'var(--bg-surface)', border: `1px solid ${isToday ? 'var(--lime)' : 'var(--border)'}`, color: isToday ? '#14181d' : 'var(--text-primary)' }}>
              <span className="text-[9.5px] font-black" style={{ letterSpacing: '0.06em', color: isToday ? '#3b4a00' : 'var(--text-muted)' }}>{isToday ? 'TODAY' : dayShort(d)}</span>
              <span className="text-[15px] font-black mt-0.5">{dayNum(d)}</span>
            </div>,
            ...PARTS.map(p => {
              const on = picked.has(key(d, p)), ok = usable(d, p)
              return (
                <button key={key(d, p)} type="button" {...whyNot(!ok && 'That time has already passed', () => toggle(d, p))} aria-pressed={on} aria-label={`${d} ${PART_LABEL[p]}`} data-testid="fmg-cell"
                  className="rounded-[11px] flex items-center justify-center transition-colors aria-disabled:!opacity-30" style={{ height: 'var(--fmg-h, 40px)', background: on ? 'var(--brand-primary)' : 'var(--bg-raised)', border: `1px solid ${on ? 'var(--brand-primary)' : 'var(--border)'}`, color: '#fff' }}>
                  {on && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
                </button>
              )
            }),
          ]
        })}
      </div>

      </div>
      <div>
      {/* Where: your nearby clubs as chips (home club picked). Everything else is behind "More clubs", a search sheet. */}
      <div className="flex items-baseline justify-between mt-6 lg:mt-7 mb-2.5">
        <span className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: 'var(--text-muted)' }}>Where</span>
        {homeClub && <span className="text-[12px] font-extrabold" style={{ color: 'var(--brand-primary-text)' }}>Near {shortName(homeClub.name)}</span>}
      </div>
      <div className="flex flex-wrap gap-2" data-testid="fmg-clubs">
        {chipClubs.map(c => {
          const on = venues.includes(c.slug)
          return (
            <button key={c.slug} type="button" aria-pressed={on} onClick={() => toggleClub(c.slug)} data-testid="fmg-club"
              className="inline-flex items-center gap-2 rounded-full pl-1.5 pr-3.5 text-[13.5px] font-extrabold max-w-full"
              style={{ minHeight: 40, color: 'var(--text-primary)', background: on ? 'var(--chat-quiet-bg, transparent)' : 'var(--bg-surface)', border: `1.5px solid ${on ? 'var(--brand-primary)' : 'var(--border)'}` }}>
              <ClubDot club={c} />
              <span className="truncate">{shortName(c.name)}</span>
              {on && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--brand-primary)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
            </button>
          )
        })}
        {clubs.length > chipClubs.length && (
          <button type="button" onClick={() => setSheet(true)} data-testid="fmg-more-clubs" className="inline-flex items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-extrabold"
            style={{ minHeight: 40, color: 'var(--text-secondary, var(--text-primary))', border: '1.5px dashed var(--border-strong, var(--border))' }}>
            <span aria-hidden className="text-[16px] leading-none">+</span> More clubs
          </button>
        )}
      </div>

      {/* Game: two cards with an icon and one line each. */}
      <div className="text-[11px] font-extrabold uppercase mt-6 mb-2.5" style={{ letterSpacing: '0.12em', color: 'var(--text-muted)' }}>Game</div>
      <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Game">
        {(['friendly', 'competitive'] as Kind[]).map(k => {
          const on = kind === k
          const friendly = k === 'friendly'
          return (
            <button key={k} type="button" role="radio" aria-checked={on} onClick={() => setKind(k)} data-testid={`fmg-kind-${k}`}
              className="relative text-left rounded-[18px] p-3.5 transition-[box-shadow,border-color]"
              style={{ background: on ? (friendly ? 'linear-gradient(160deg, rgba(212,245,60,.16), rgba(212,245,60,.03))' : 'linear-gradient(160deg, rgba(242,140,56,.16), rgba(242,140,56,.03))') : 'var(--bg-surface)',
                border: `1.5px solid ${on ? (friendly ? 'var(--lime-edge, #b9d82a)' : '#F28C38') : 'var(--border)'}`, boxShadow: on ? `0 0 0 3px ${friendly ? 'rgba(212,245,60,.14)' : 'rgba(242,140,56,.14)'}` : 'none' }}>
              {on && <span aria-hidden className="absolute grid place-items-center rounded-full" style={{ top: 10, right: 10, width: 22, height: 22, background: friendly ? '#d4f53c' : '#F28C38', color: '#14181d' }}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>}
              <span aria-hidden className="grid place-items-center rounded-[11px] mb-2.5" style={{ width: 36, height: 36, background: friendly ? 'rgba(212,245,60,.16)' : 'rgba(242,140,56,.16)', color: friendly ? 'var(--lime-tag)' : 'var(--busy-amber)' }}>
                {friendly
                  ? <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c1.8 1.8 5.2 1.8 7 0M9 9.5h.01M15 9.5h.01"/></svg>
                  : <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><path d="M8 4h8v4a4 4 0 0 1-8 0V4zM6 5H4v2a3 3 0 0 0 3 3M18 5h2v2a3 3 0 0 1-3 3M12 12v4M8 20h8M10 16h4"/></svg>}
              </span>
              <span className="block text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>{friendly ? 'Friendly' : 'Competitive'}</span>
              <span className="block text-[12.5px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>{friendly ? 'Just for fun. Doesn\u2019t change your level.' : 'Counts towards your level.'}</span>
            </button>
          )
        })}
      </div>

      {/* The button stays at the bottom of the screen and says what you picked. */}
      <div className="fixed z-30 left-0 right-0 px-3 pt-4 pb-2 bottom-[calc(64px+env(safe-area-inset-bottom))] md:static md:z-auto md:px-0 md:pt-0 md:pb-0 md:mt-6 md:!bg-none" data-testid="fmg-go-bar" style={{ background: 'linear-gradient(180deg, transparent, var(--bg-base) 40%)' }}>
        <button type="button" {...whyNot(!busy && (!venues.length ? 'Pick at least one club' : !count && 'Tap at least one time you can play'), save)} disabled={busy} data-testid="fmg-go"
          className="w-full rounded-full flex items-center justify-between gap-3 pl-6 pr-2 text-left disabled:opacity-100"
          style={{ minHeight: 60, background: ready ? 'var(--lime)' : 'var(--bg-raised)', color: ready ? '#14181d' : 'var(--text-muted)', boxShadow: ready ? '0 10px 28px rgba(212,245,60,.25)' : 'none', border: ready ? 'none' : '1px solid var(--border)' }}>
          <span className="min-w-0">
            <span className="block text-[16px] font-black leading-tight">{busy ? 'One moment\u2026' : editing ? 'Save my times' : 'Find me a game'}</span>
            <span className="block text-[12.5px] font-extrabold truncate" style={{ opacity: ready ? 0.75 : 1 }} data-testid="fmg-summary">
              {count ? `${count} ${count === 1 ? 'time' : 'times'}` : <>Tap a time<span className="lg:hidden"> above</span></>} · {venues.length} {venues.length === 1 ? 'club' : 'clubs'} · {kind === 'friendly' ? 'Friendly' : 'Competitive'}
            </span>
          </span>
          <span aria-hidden className="grid place-items-center rounded-full shrink-0" style={{ width: 44, height: 44, background: ready ? '#14181d' : 'var(--bg-surface)', color: ready ? '#d4f53c' : 'var(--text-muted)' }}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </span>
        </button>
      </div>
      {editing && <button type="button" onClick={() => setEditing(false)} className="block mx-auto mt-3 text-[13.5px] font-bold" style={{ color: 'var(--text-muted)' }}>Cancel</button>}
      </div>
      </div>
      {sheet && <ClubSheet clubs={clubs} home={home} area={area} picked={venues} onToggle={toggleClub} onClose={() => setSheet(false)} />}
    </div>
  )
}

// Under a club's name: its town (unless the name already says it) and how far it is; the home club says so instead.
function clubLine(c: Club, home: string | null): string {
  if (c.slug === home) return 'Your club'
  const place = shortName(c.name).toLowerCase().includes(c.place.toLowerCase()) ? '' : c.place
  const km = c.km != null ? `${c.km < 10 ? c.km.toFixed(1) : Math.round(c.km)} km` : ''
  return [place, km].filter(Boolean).join(' \u00b7 ')
}

function ClubDot({ club }: { club: Club }) {
  return (
    <span className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-black text-white shrink-0" style={{ background: club.tint }} aria-hidden>
      {shortName(club.name).slice(0, 2).toUpperCase()}
    </span>
  )
}

// "More clubs": a sheet that slides up (a centred box on a computer). Search by name or town, nearest first, tick
// the ones you want.
function ClubSheet({ clubs, home, area, picked, onToggle, onClose }: { clubs: Club[]; home: string | null; area: YourArea; picked: string[]; onToggle: (slug: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  // Only your country's clubs, your city first; other countries behind one link (or already picked).
  const abroad = clubs.filter(c => c.inCountry === false)
  const [everywhere, setEverywhere] = useState(false)
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    return () => { window.removeEventListener('keydown', esc) }
  }, [onClose])
  const words = q.trim().toLowerCase()
  const shown = clubs.filter(c => (everywhere || c.inCountry !== false || picked.includes(c.slug)) && (!words || `${c.name} ${c.place} ${c.city ?? ''}`.toLowerCase().includes(words)))
  const groups: { label: string; rows: Club[] }[] = area.country ? [
    { label: area.city ? `In ${area.city}` : `In ${area.country}`, rows: shown.filter(c => c.inCountry !== false && (area.city ? c.near : true)) },
    { label: `Elsewhere in ${area.country}`, rows: area.city ? shown.filter(c => c.inCountry !== false && !c.near) : [] },
    { label: 'Other countries', rows: shown.filter(c => c.inCountry === false) },
  ].filter(g => g.rows.length) : [{ label: clubs.some(c => c.km != null) ? 'Nearest first' : 'All clubs', rows: shown }]
  return (
    <div className="fixed inset-0 z-[70] flex items-end md:items-center justify-center" role="dialog" aria-modal="true" aria-label="Add clubs" data-testid="fmg-club-sheet">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0" style={{ background: 'rgba(0,0,0,.55)' }} />
      <div className="sheet-panel relative w-full md:max-w-[440px] rounded-t-[26px] md:rounded-[24px] flex flex-col"
        style={{ maxHeight: '86dvh', background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: '0 -20px 50px rgba(0,0,0,.4)' }}>
        <div className="px-4 pt-3 pb-3">
          <div aria-hidden className="mx-auto mb-3 rounded-full md:hidden" style={{ width: 40, height: 5, background: 'var(--border-strong, var(--border))' }} />
          <div className="text-[19px] font-black mb-3" style={{ color: 'var(--text-primary)' }}>Add clubs</div>
          <label className="flex items-center gap-2 rounded-full px-4" style={{ minHeight: 46, background: 'var(--bg-base)', border: '1px solid var(--border)' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2.4" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder={area.country && !everywhere ? `Search clubs in ${area.country}` : 'Search clubs or towns'} aria-label="Search clubs or towns" data-testid="fmg-club-search"
              className="flex-1 bg-transparent outline-none text-[15px]" style={{ color: 'var(--text-primary)' }} />
          </label>
        </div>
        <div className="px-4 overflow-y-auto flex-1">
          {groups.map(g => (
            <div key={g.label} data-testid="fmg-sheet-group">
              <div className="text-[10.5px] font-black uppercase mb-1 mt-3 first:mt-0" style={{ letterSpacing: '0.12em', color: 'var(--text-muted)' }}>{g.label}</div>
              {g.rows.map(c => {
            const on = picked.includes(c.slug)
            return (
              <button key={c.slug} type="button" aria-pressed={on} onClick={() => onToggle(c.slug)} data-testid="fmg-sheet-club"
                className="w-full flex items-center gap-3 py-2.5 text-left" style={{ borderBottom: '1px solid var(--border)' }}>
                <ClubDot club={c} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>{shortName(c.name)}</span>
                  <span className="block text-[12px]" style={{ color: 'var(--text-muted)' }}>{clubLine(c, home)}</span>
                </span>
                <span aria-hidden className="grid place-items-center rounded-full shrink-0" style={{ width: 24, height: 24, background: on ? 'var(--brand-primary)' : 'transparent', border: `1.5px solid ${on ? 'var(--brand-primary)' : 'var(--border-strong, var(--border))'}`, color: '#fff' }}>
                  {on && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
                </span>
              </button>
            )
              })}
            </div>
          ))}
          {abroad.length > 0 && area.country && !everywhere && (
            <button type="button" onClick={() => setEverywhere(true)} data-testid="fmg-other-countries" className="w-full text-center text-[13.5px] font-extrabold py-3" style={{ color: 'var(--brand-primary-text)' }}>Show clubs in other countries</button>
          )}
          {!shown.length && <p className="text-[13.5px] py-6 text-center" style={{ color: 'var(--text-muted)' }}>No clubs match &ldquo;{q}&rdquo;</p>}
        </div>
        <div className="p-4">
          <button type="button" onClick={onClose} data-testid="fmg-club-done" className="w-full rounded-full text-[15.5px] font-black" style={{ minHeight: 52, background: 'var(--lime)', color: '#14181d' }}>
            Done{picked.length ? ` \u00b7 ${picked.length} ${picked.length === 1 ? 'club' : 'clubs'}` : ''}
          </button>
        </div>
      </div>
    </div>
  )
}
