'use client'

// Find me a game: tap when you're free, pick your clubs and friendly or competitive, and we look. While we look, a
// calm "We're on it" screen; the moment a game is found it opens.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { PARTS, PART_LABEL, PART_WINDOW, GAME_MINUTES, MIN_LEAD_MINUTES, type Part, type Kind, type Slot } from '@/lib/find-game'

type Club = { slug: string; name: string }
type Mine =
  | { state: 'none' }
  | { state: 'looking'; slots: Slot[]; labels: string[]; venues: string[]; kind: Kind; level: number; others: number }
  | { state: 'offered'; matchId: string }

const addDays = (date: string, n: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const dayShort = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-NZ', { weekday: 'short', timeZone: 'UTC' }).toUpperCase()
const dayNum = (date: string) => Number(date.slice(8, 10))
const toMin = (t: string) => parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3, 5), 10)
const CLUB_TINTS = ['#7c4dff', '#10a37f', '#e5482c', '#f5b400', '#2f70cc']

export default function FindMe({ today, nowMinutes, clubs, home, level }: { today: string; nowMinutes: number; clubs: Club[]; home: string | null; level: number | null }) {
  const router = useRouter()
  const [mine, setMine] = useState<Mine | null>(null)
  const [editing, setEditing] = useState(false)
  const [week, setWeek] = useState<0 | 1>(0)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [venues, setVenues] = useState<string[]>(home && clubs.some(c => c.slug === home) ? [home] : clubs.slice(0, 1).map(c => c.slug))
  const [kind, setKind] = useState<Kind>('friendly')
  const [busy, setBusy] = useState(false)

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
    if (!confirm('Stop looking for a game?')) return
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
  return (
    <div className="max-w-[480px] mx-auto pb-6" data-testid="fmg-form">
      <h1 className="text-[24px] font-black" style={{ color: 'var(--text-primary)', letterSpacing: '-0.02em', borderLeft: 0, paddingLeft: 0 }}>Find me a game</h1>
      <p className="text-[14px] mt-0.5" style={{ color: 'var(--text-muted)' }}>Tap when you&apos;re free. We&apos;ll find three players at your level.</p>

      <div className="flex items-center justify-between mt-5 mb-2.5">
        <span className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: 'var(--text-muted)' }}>When are you free?</span>
        <div className="flex rounded-full p-[3px]" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)' }} role="tablist">
          {(['This week', 'Next'] as const).map((l, i) => (
            <button key={l} type="button" role="tab" aria-selected={week === i} onClick={() => setWeek(i as 0 | 1)} data-testid={`fmg-week-${i}`}
              className="rounded-full px-3 py-1 text-[12px] font-extrabold" style={week === i ? { background: 'var(--bg-surface)', color: 'var(--text-primary)', boxShadow: '0 1px 4px rgba(0,0,0,.2)' } : { color: 'var(--text-muted)' }}>{l}</button>
          ))}
        </div>
      </div>
      <div className="grid gap-1.5 items-center" style={{ gridTemplateColumns: '50px repeat(3, 1fr)' }} data-testid="fmg-grid">
        <span />
        {PARTS.map(p => <span key={p} className="text-center text-[11.5px] font-extrabold" style={{ color: 'var(--text-muted)' }}>{PART_LABEL[p]}</span>)}
        {days.map(d => {
          const isToday = d === today
          return [
            <div key={d} className="flex flex-col items-center justify-center rounded-[11px] leading-none" style={{ height: 40, background: isToday ? 'var(--lime)' : 'var(--bg-surface)', border: `1px solid ${isToday ? 'var(--lime)' : 'var(--border)'}`, color: isToday ? '#14181d' : 'var(--text-primary)' }}>
              <span className="text-[9.5px] font-black" style={{ letterSpacing: '0.06em', color: isToday ? '#3b4a00' : 'var(--text-muted)' }}>{isToday ? 'TODAY' : dayShort(d)}</span>
              <span className="text-[15px] font-black mt-0.5">{dayNum(d)}</span>
            </div>,
            ...PARTS.map(p => {
              const on = picked.has(key(d, p)), ok = usable(d, p)
              return (
                <button key={key(d, p)} type="button" onClick={() => toggle(d, p)} disabled={!ok} aria-pressed={on} aria-label={`${d} ${PART_LABEL[p]}`} data-testid="fmg-cell"
                  className="rounded-[11px] flex items-center justify-center transition-colors disabled:opacity-30" style={{ height: 40, background: on ? 'var(--brand-primary)' : 'var(--bg-raised)', border: `1px solid ${on ? 'var(--brand-primary)' : 'var(--border)'}`, color: '#fff' }}>
                  {on && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
                </button>
              )
            }),
          ]
        })}
      </div>

      <div className="text-[11px] font-extrabold uppercase mt-6 mb-2.5" style={{ letterSpacing: '0.12em', color: 'var(--text-muted)' }}>Where</div>
      <div className="grid grid-cols-2 gap-2" data-testid="fmg-clubs">
        {clubs.map((c, i) => {
          const on = venues.includes(c.slug)
          return (
            <button key={c.slug} type="button" aria-pressed={on} onClick={() => setVenues(v => on ? v.filter(x => x !== c.slug) : [...v, c.slug])}
              className="flex items-center gap-2.5 rounded-[16px] px-3 text-left" style={{ minHeight: 56, background: on ? 'var(--chat-quiet-bg, transparent)' : 'var(--bg-surface)', border: `1.5px solid ${on ? 'var(--brand-primary)' : 'var(--border)'}` }}>
              <span className="w-7 h-7 rounded-[8px] flex items-center justify-center text-[10.5px] font-black text-white shrink-0" style={{ background: CLUB_TINTS[i % CLUB_TINTS.length] }}>{c.name.replace(/^Pacific Padel /, '').slice(0, 2).toUpperCase()}</span>
              <span className="text-[14px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>{c.name.replace(/^Pacific Padel /, '')}</span>
            </button>
          )
        })}
      </div>

      <div className="text-[11px] font-extrabold uppercase mt-6 mb-2.5" style={{ letterSpacing: '0.12em', color: 'var(--text-muted)' }}>Game</div>
      <div className="grid grid-cols-2 rounded-[14px] p-[3px]" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)' }} role="tablist">
        {(['friendly', 'competitive'] as Kind[]).map(k => (
          <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)} data-testid={`fmg-kind-${k}`}
            className="rounded-[11px] py-2.5 text-[14px] font-extrabold" style={kind === k ? { background: 'var(--bg-surface)', color: 'var(--text-primary)', boxShadow: '0 1px 4px rgba(0,0,0,.2)' } : { color: 'var(--text-muted)' }}>{k === 'friendly' ? 'Friendly' : 'Competitive'}</button>
        ))}
      </div>
      <p className="text-[12.5px] mt-2 text-center" style={{ color: 'var(--text-muted)' }}>Friendly: just for fun · Competitive: counts towards your level</p>

      <p className="text-[13px] text-center mt-6" style={{ color: 'var(--text-muted)' }} data-testid="fmg-summary">
        {count ? `${count} ${count === 1 ? 'time' : 'times'}` : 'No times yet'} · {venues.length} {venues.length === 1 ? 'club' : 'clubs'} · {kind === 'friendly' ? 'Friendly' : 'Competitive'}{level != null ? ` · level ${level.toFixed(1)}` : ''}
      </p>
      <button type="button" onClick={save} disabled={busy || !count || !venues.length} data-testid="fmg-go"
        className="w-full rounded-full mt-2.5 text-[16px] font-black disabled:opacity-100" style={{ minHeight: 54, background: busy || !count || !venues.length ? 'var(--bg-raised)' : 'var(--lime)', color: busy || !count || !venues.length ? 'var(--text-muted)' : '#14181d' }}>
        {busy ? 'One moment…' : editing ? 'Save my times' : 'Find me a game'}
      </button>
      {editing && <button type="button" onClick={() => setEditing(false)} className="block mx-auto mt-3 text-[13.5px] font-bold" style={{ color: 'var(--text-muted)' }}>Cancel</button>}
    </div>
  )
}
