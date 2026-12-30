'use client'

import { useEffect, useState } from 'react'
import { skillLabelForRating } from '@/lib/skill-levels'
import { clampRange, levelNumber, MAX_RATING, MIN_RATING } from '@/lib/matchmaking'
import { ANY_RANGE, LEVEL_BANDS, activePreset, coverage, describeRange, presetRanges, toggleBand } from '@/lib/level-bands'

// "Who should join?" when opening a game: one list, each choice with how many players it reaches. Similar to me, A bit
// wider or Any level is all most people need; "Pick the levels" opens the five named levels to tap and, if wanted, an
// exact two-handle slider. See lib/level-bands.ts for the rules.
export default function LevelRangePicker({ rating, min, max, openToAll, venueSlug, onRange, onOpenToAll }: {
  rating: number | null
  min: number
  max: number
  openToAll: boolean
  venueSlug: string | null
  onRange: (min: number, max: number) => void
  onOpenToAll: (v: boolean) => void
}) {
  const [reach, setReach] = useState<number | null | 'error'>(null) // players the current range reaches
  const [counts, setCounts] = useState<{ similar: number | null; wider: number | null; any: number } | null>(null)
  const [fine, setFine] = useState(false)
  const [picking, setPicking] = useState(false) // "Pick the levels" is open

  const range = openToAll ? ANY_RANGE : { min, max }
  const lo = range.min, hi = range.max
  const presets = presetRanges(rating)
  const active = activePreset(range, openToAll, rating)
  const cover = coverage(range)

  // How many players the current range reaches. Looked up a moment after the range stops moving.
  useEffect(() => {
    if (!venueSlug) { setReach(null); return }
    setReach(null)
    const controller = new AbortController()
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/matchmaking/reach?venue=${encodeURIComponent(venueSlug)}&min=${lo}&max=${hi}`, { signal: controller.signal })
        const body = await res.json().catch(() => ({}))
        setReach(res.ok && typeof body.count === 'number' ? body.count : 'error')
      } catch (err) {
        if ((err as Error).name !== 'AbortError') setReach('error')
      }
    }, 300)
    return () => { clearTimeout(t); controller.abort() }
  }, [venueSlug, lo, hi])

  // How many players each quick choice reaches: one request, once per club and level.
  useEffect(() => {
    setCounts(null)
    if (!venueSlug) return
    const list = [...(presets ? [presets.similar, presets.wider] : []), ANY_RANGE]
    const controller = new AbortController()
    ;(async () => {
      try {
        const res = await fetch(`/api/matchmaking/reach?venue=${encodeURIComponent(venueSlug)}&ranges=${list.map(r => `${r.min}:${r.max}`).join(',')}`, { signal: controller.signal })
        const body = await res.json().catch(() => ({}))
        if (!res.ok || !Array.isArray(body.counts)) return
        const c: number[] = body.counts
        const o = presets ? 2 : 0
        setCounts({ similar: presets ? c[0] : null, wider: presets ? c[1] : null, any: c[o] })
      } catch { /* the counts are a nicety: without them the choices still work */ }
    })()
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venueSlug, rating])

  const pct = (v: number) => (v - MIN_RATING) / (MAX_RATING - MIN_RATING)
  const pos = (v: number) => `calc(12px + (100% - 24px) * ${pct(v)})`

  const chooseRange = (r: { min: number; max: number }) => { onOpenToAll(false); onRange(r.min, r.max) }
  const tapBand = (i: number) => { if (openToAll) chooseRange({ min: LEVEL_BANDS[i].lo, max: LEVEL_BANDS[i].hi }); else { const r = toggleBand(range, i); onRange(r.min, r.max) } }

  const choices: { id: 'similar' | 'wider' | 'any'; title: string; sub: string; n: number | null; pick: () => void }[] = [
    ...(presets ? [
      { id: 'similar' as const, title: 'Similar to me', sub: 'Your level only', n: counts?.similar ?? null, pick: () => chooseRange(presets.similar) },
      { id: 'wider' as const, title: 'A bit wider', sub: 'One level either side', n: counts?.wider ?? null, pick: () => chooseRange(presets.wider) },
    ] : []),
    { id: 'any' as const, title: 'Any level', sub: 'Fills fastest, least even', n: counts?.any ?? null, pick: () => onOpenToAll(true) },
  ]

  // A range that isn't one of the quick choices can only have come from picking levels.
  const custom = picking || active === null
  const people = (n: number) => `${n} ${n === 1 ? 'player' : 'players'}`
  const dot = (on: boolean) => <span aria-hidden className="shrink-0 rounded-full" style={{ width: 22, height: 22, border: on ? '7px solid var(--lime)' : '2px solid var(--text-subtle)' }} />
  const row = (o: { id: string; on: boolean; title: string; sub: string; n: number | null; line: boolean; pick: () => void }) => (
    <button key={o.id} type="button" role="radio" aria-checked={o.on} data-testid={`level-preset-${o.id}`} onClick={o.pick}
      className="w-full flex items-center gap-3 px-4 py-3 text-left" style={{ minHeight: 62, borderTop: o.line ? '1px solid var(--border)' : undefined }}>
      {dot(o.on)}
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-extrabold leading-tight" style={{ color: 'var(--text-primary)' }}>{o.title}</span>
        <span className="block text-[12.5px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>{o.sub}</span>
      </span>
      {o.n !== null && <span className="text-[13px] font-extrabold whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>{people(o.n)}</span>}
    </button>
  )

  return (
    <div data-testid="level-range">
      <h3 className="text-[16px] font-bold mb-2 px-0.5" style={{ color: 'var(--text-primary)' }}>Who should join?</h3>
      {/* Runs the full width of the Open play card it sits in: a list with lines, not a box in a box. */}
      <div className="-mx-4" style={{ borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
        <div role="radiogroup" aria-label="Who should join?">
          {choices.map((c, i) => row({ ...c, on: !custom && active === c.id, line: i > 0, pick: () => { setPicking(false); setFine(false); c.pick() } }))}
          {row({ id: 'levels', on: custom, title: 'Pick the levels', sub: custom ? 'Tap the ones you want' : 'Beginner to Elite, or an exact range', n: custom && typeof reach === 'number' ? reach : null, line: true, pick: () => setPicking(true) })}
        </div>
        {custom && (
          <div className="px-4 pb-3" data-testid="level-pick">
            <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Levels that can join">
              {LEVEL_BANDS.map((b, i) => {
                const c = cover[i]
                return (
                  <button key={b.value} type="button" aria-pressed={c === 'full'} data-testid={`level-band-${b.value}`} data-cover={c} onClick={() => tapBand(i)}
                    className="rounded-[12px] px-1 text-center" style={{ minHeight: 52, color: 'var(--text-primary)', background: c === 'full' ? 'rgba(212,245,60,.14)' : undefined, border: c === 'none' ? '1px solid var(--border)' : `1.5px ${c === 'part' ? 'dashed' : 'solid'} var(--lime-text)` }}>
                    <span className="block text-[13.5px] font-extrabold leading-tight">{b.label}</span>
                    <span className="block text-[12px] font-bold mt-0.5" style={{ color: 'var(--text-muted)' }}>{b.lo === MIN_RATING ? `up to ${b.hi}` : b.hi === MAX_RATING ? `${b.lo}+` : `${b.lo} to ${b.hi}`}</span>
                  </button>
                )
              })}
            </div>
            {rating !== null && <p className="text-[13px] mt-2.5 px-0.5" style={{ color: 'var(--text-muted)' }}>You are {levelNumber(rating)}, <b style={{ color: 'var(--text-primary)' }}>{skillLabelForRating(rating)}</b>.</p>}
            {!openToAll && (
              <button type="button" aria-expanded={fine} data-testid="level-fine" onClick={() => setFine(!fine)} className="text-[13.5px] font-bold px-0.5 mt-1" style={{ color: 'var(--brand-primary-text)', minHeight: 36 }}>
                {fine ? 'Hide the exact range' : 'Set an exact range'}
              </button>
            )}
            {!openToAll && fine && (
              <div className="mt-1 px-0.5" data-testid="level-exact">
                <div className="flex justify-between text-[13px] font-bold" style={{ color: 'var(--text-primary)' }}><span>Lowest {levelNumber(lo)}</span><span>Highest {levelNumber(hi)}</span></div>
                <div className="relative mt-7">
                  <div className="absolute left-0 right-0 rounded-full" style={{ top: 10, height: 8, background: 'var(--bg-raised)' }} />
                  <div className="absolute rounded-full" style={{ top: 10, height: 8, left: pos(lo), width: `calc((100% - 24px) * ${pct(hi) - pct(lo)})`, background: 'var(--brand-primary)' }} />
                  {rating !== null && <span className="absolute text-[12px] font-extrabold whitespace-nowrap" style={{ top: -21, left: pos(rating), transform: 'translateX(-50%)', color: 'var(--brand-primary-text)' }}>You {levelNumber(rating)}</span>}
                  <div className="dual-range">
                    <input type="range" aria-label="Lowest level" min={MIN_RATING} max={MAX_RATING} step={0.5} value={lo}
                      onChange={e => { const c = clampRange(Number(e.target.value), Math.max(hi, Number(e.target.value) + 0.5)); onRange(c.min, c.max) }} />
                    <input type="range" aria-label="Highest level" min={MIN_RATING} max={MAX_RATING} step={0.5} value={hi}
                      onChange={e => { const c = clampRange(Math.min(lo, Number(e.target.value) - 0.5), Number(e.target.value)); onRange(c.min, c.max) }} />
                  </div>
                </div>
                <div className="text-[12.5px] mt-1" style={{ color: 'var(--text-muted)' }}>{describeRange(range)}</div>
              </div>
            )}
          </div>
        )}
      </div>
      {reach === 0 && <p className="text-[13px] mt-2 px-0.5 leading-snug" data-testid="reach-none" style={{ color: 'var(--text-muted)' }}>No players near you at this level yet, so it may take a while to fill.{openToAll ? '' : ' A wider choice fills faster.'}</p>}
    </div>
  )
}
