'use client'
import { whyNot } from '@/lib/why'
import Glyph from '@/components/ui/Glyph'
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { addPoint, isComplete, parseSpoken, spokenScore, validScore, type Score } from '@/lib/americano-live'
import { canSpeak, speak, useLive } from '@/components/live/live-client'

type Mode = 'tap' | 'voice'
const BLUE = 'linear-gradient(160deg, #2457c5, #163a8a)'
const and = (n: [string, string]) => `${n[0].split(' ')[0]} & ${n[1].split(' ')[0]}`

function getRecognizer(): any {
  if (typeof window === 'undefined') return null
  const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
  return SR ? new SR() : null
}

// The court's scoring phone: tap a team to add a point, or say the score. Confirm at the end and the next round
// appears once every court has finished.
export default function ScoreMatch({ tournamentId, matchId }: { tournamentId: string; matchId: string }) {
  const { state, reload, error } = useLive(tournamentId, 2500)
  // This round's court, or a match from an earlier round (shown as its final score, which the club team can change).
  const court = useMemo(() => {
    const now = state?.courts.find(c => c.matchId === matchId)
    if (now || !state) return now ?? null
    for (const r of state.rounds) {
      const m = r.matches.find(x => x.matchId === matchId)
      if (m && m.done) return { matchId, court: m.court, round: r.round, t1: m.t1, t2: m.t2, f1: [m.t1[0].split(' ')[0], m.t1[1].split(' ')[0]] as [string, string], f2: [m.t2[0].split(' ')[0], m.t2[1].split(' ')[0]] as [string, string], score: { a: m.a ?? 0, b: m.b ?? 0 }, done: true, version: 0, started: true, ids: [] as string[] }
    }
    return null
  }, [state, matchId])
  // What's on the screen. Kept in refs as well, so a point called or tapped while another is still saving counts on top
  // of it instead of being lost. `safe` is the last score (and undo list) the server has.
  const [score, showScore] = useState<Score | null>(null)
  const [history, showHistory] = useState<Score[]>([])
  const now = useRef<Score | null>(null), undos = useRef<Score[]>([]), version = useRef(0)
  const safe = useRef<{ score: Score; undos: Score[] } | null>(null), waiting = useRef<{ say: boolean } | null>(null), sending = useRef(false)
  const setTo = (next: Score, h: Score[]) => { now.current = next; undos.current = h; showScore(next); showHistory(h) }
  // Undo still works after the phone locks or the page reloads: the list is kept on this phone with the version it's for.
  const KEEP = `pt-score-${matchId}`
  const keep = () => { try { localStorage.setItem(KEEP, JSON.stringify({ v: version.current, h: undos.current })) } catch { /* fine */ } }
  const kept = (v: number): Score[] => { try { const k = JSON.parse(localStorage.getItem(KEEP) ?? 'null'); return k?.v === v && Array.isArray(k.h) ? k.h : [] } catch { return [] } }
  const [mode, setMode] = useState<Mode>('tap')
  const [heard, setHeard] = useState<{ text: string; ok: string | null } | null>(null)
  const [listening, setListening] = useState(false)
  const [saving, setSaving] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [fixing, setFixing] = useState<{ a: string; b: string } | null>(null)
  // Say each new score out loud after voice scoring. Off unless switched on (remembered on this phone).
  const [sayBack, setSayBack] = useState(false)
  useEffect(() => { try { setSayBack(localStorage.getItem('pt-say-back') === '1') } catch { /* off */ } }, [])
  const toggleSayBack = (on: boolean) => { setSayBack(on); try { localStorage.setItem('pt-say-back', on ? '1' : '0') } catch { /* fine */ } }
  const rec = useRef<any>(null)
  const voiceOk = useMemo(() => typeof window !== 'undefined' && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition), [])
  const target = state?.target ?? 24

  // Take the score from the server when we first load it, or when another phone changed it (its points aren't ours to undo).
  useEffect(() => {
    if (!court) return
    if (now.current === null) { version.current = court.version; setTo(court.score, kept(court.version)); safe.current = { score: court.score, undos: undos.current } }
    else if (court.version > version.current && !sending.current) { version.current = court.version; setTo(court.score, []); safe.current = { score: court.score, undos: [] } }
    if (court.done) { setConfirmed(true); try { localStorage.removeItem(KEEP) } catch { /* fine */ } }
  }, [court?.version, court?.done]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (state && score === null) setMode(state.scoring === 'voice' ? 'voice' : 'tap') }, [state?.scoring]) // eslint-disable-line react-hooks/exhaustive-deps

  function save(next: Score, opts: { undo?: boolean; say?: boolean } = {}) {
    if (!now.current || !court) return
    if (!validScore(next, target)) { toast.error(`A match is ${target} points in total.`); return }
    setTo(next, opts.undo ? undos.current.slice(0, -1) : [...undos.current, now.current].slice(-50))
    waiting.current = { say: !!opts.say }
    void sendAll()
  }
  // One save at a time; anything added meanwhile goes in the next one. If a save fails, back to what the server has.
  async function sendAll() {
    if (sending.current) return
    sending.current = true; setSaving(true)
    const back = (msg: string) => { waiting.current = null; if (safe.current) setTo(safe.current.score, safe.current.undos); toast.error(msg) }
    while (waiting.current && now.current) {
      const { say } = waiting.current, next = now.current, h = undos.current
      waiting.current = null
      try {
        const r = await fetch('/api/tournaments/live', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ matchId, a: next.a, b: next.b, version: version.current }) })
        const d = await r.json().catch(() => ({}))
        if (r.ok) { version.current = d.version; safe.current = { score: next, undos: h }; keep(); if (say && sayBack) speak(spokenScore(next)) }
        else if (r.status === 409 && d.score) { waiting.current = null; version.current = d.version; setTo(d.score, []); safe.current = { score: d.score, undos: [] }; toast('The score was changed on another phone.') }
        else back(d.error ?? 'Could not save that point.')
      } catch { back('No connection. Try that point again.') }
    }
    sending.current = false; setSaving(false)
  }
  const tap = (team: 1 | 2) => now.current && save(addPoint(now.current, team, target))
  const undo = () => { const last = undos.current[undos.current.length - 1]; if (last) save(last, { undo: true }) }

  // Voice: tap the mic once and it keeps listening, so players just call the score out during play. Each thing
  // heard is handled with the latest score (onHeard is refreshed every render). Tap the mic again to stop.
  const keepOn = useRef(false)
  const onHeard = useRef<(alts: string[]) => void>(() => {})
  onHeard.current = (alts: string[]) => {
    if (!court || !now.current) return
    const names = { one: court.t1, two: court.t2 }
    const said = alts.map(t => ({ t, p: parseSpoken(t, names) })).find(x => x.p) ?? { t: alts[0] ?? '', p: null }
    if (!said.p) { if (said.t.trim()) { setHeard({ text: said.t, ok: null }); if (sayBack) speak("Sorry, I didn't catch that.") } return }
    if (said.p.kind === 'undo') { const can = undos.current.length > 0; setHeard({ text: said.t, ok: can ? 'Undone' : null }); undo(); return }
    const next = said.p.kind === 'set' ? said.p.score : addPoint(now.current, said.p.team, target)
    if (!validScore(next, target)) { setHeard({ text: said.t, ok: null }); if (sayBack) speak(`That's more than ${target} points.`); return }
    setHeard({ text: said.t, ok: `${next.a} – ${next.b}` })
    save(next, { say: true })
  }
  function stopListening() { keepOn.current = false; try { rec.current?.stop() } catch { /* already stopped */ } setListening(false) }
  function startOnce() {
    const r = getRecognizer()
    if (!r) { keepOn.current = false; setListening(false); return }
    rec.current = r
    r.lang = 'en-NZ'; r.interimResults = false; r.maxAlternatives = 3; r.continuous = false
    r.onresult = (e: any) => onHeard.current(Array.from(e.results?.[0] ?? []).map((a: any) => a.transcript))
    r.onerror = (e: any) => { if (e?.error === 'not-allowed' || e?.error === 'service-not-allowed') { keepOn.current = false; setListening(false); toast.error('Allow the microphone for this site to score by voice.') } }
    r.onend = () => { if (keepOn.current) setTimeout(() => { if (keepOn.current) startOnce() }, 250); else setListening(false) }
    try { r.start() } catch { /* starting again shortly */ }
  }
  function listen() {
    if (keepOn.current) { stopListening(); return }
    if (!court) return
    keepOn.current = true; setListening(true); startOnce()
  }
  useEffect(() => () => { keepOn.current = false; try { rec.current?.stop() } catch { /* fine */ } }, [])

  async function confirm() {
    if (!score || !court) return
    setSaving(true)
    try {
      const r = await fetch('/api/tournament-match-score', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ matchId, team1Score: score.a, team2Score: score.b }) })
      const d = await r.json().catch(() => ({}))
      if (r.ok) { setConfirmed(true); stopListening(); if (sayBack) speak(`Score saved. ${spokenScore(score)}.`); void reload() } else toast.error(d.error ?? 'Could not save the score.')
    } catch { toast.error('No connection. Try again.') }
    setSaving(false)
  }

  // Club team: put a confirmed score right (a typo). The leaderboard is worked out again from every match.
  async function fixScore() {
    if (!fixing) return
    const a = Number(fixing.a), b = Number(fixing.b)
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) { toast.error('Enter both scores as whole numbers.'); return }
    setSaving(true)
    try {
      const r = await fetch('/api/tournament-match-score', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ matchId, team1Score: a, team2Score: b, edit: true }) })
      const d = await r.json().catch(() => ({}))
      if (r.ok) { setFixing(null); toast.success('Score changed. The leaderboard is updated.'); void reload() } else toast.error(d.error ?? 'Could not change the score.')
    } catch { toast.error('No connection. Try again.') }
    setSaving(false)
  }

  if (!state) return <div className="text-center py-16 text-sm" style={{ color: 'var(--text-muted)' }} data-testid="score-loading">{error ? 'Could not load this court. It may have been cancelled, or you may be offline.' : 'Loading the court…'}</div>
  if (!state.liveReady) return <div className="text-center py-16 text-sm" style={{ color: 'var(--text-muted)' }}>Live scoring isn't switched on yet.</div>

  const shell = (title: string, pill: string, body: React.ReactNode) => (
    <div className="max-w-[480px] mx-auto flex flex-col gap-3" data-testid="score-match">
      <div className="flex items-center justify-between gap-3">
        <div className="text-[17px] font-black" style={{ color: 'var(--text-primary)' }} data-testid="score-title">{title}</div>
        <span className="text-[10.5px] font-extrabold rounded-full px-2.5 py-1 shrink-0" style={{ background: pill === 'DONE' ? 'var(--bg-raised)' : '#e5484d', color: pill === 'DONE' ? 'var(--text-muted)' : '#fff', letterSpacing: '0.08em' }}>{pill === 'DONE' ? pill : `● ${pill}`}</span>
      </div>
      {body}
      <Link href={`/tournaments/${tournamentId}/live`} className="text-center text-[13px] font-bold" style={{ color: 'var(--brand-primary-text)' }} data-testid="score-follow">Leaderboard and courts ›</Link>
    </div>
  )

  if (!court && !state.rounds.some(r => r.matches.some(m => m.matchId === matchId))) return shell('Court', 'DONE', (
    <div className="rounded-[20px] p-4 text-[14px]" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} data-testid="score-gone">This match isn&apos;t in the tournament any more. The round may have been drawn again.</div>
  ))

  // Finished: this court is done (or the round moved on).
  if (confirmed || !court) {
    const left = state.courts.filter(c => !c.done).length
    const mineNext = state.courts.find(c => !c.done && c.ids.some(i => state.mine.includes(i))) ?? null
    const others = !mineNext && state.manage ? state.courts.filter(c => !c.done) : []
    return shell(court ? `${court.court} · Round ${court.round} done` : `Round ${state.round}`, 'DONE', (
      <>
        {court && (
          <div className="text-center rounded-[20px] p-5" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }} data-testid="score-final">
            <div className="text-[12px] font-extrabold" style={{ color: 'var(--text-muted)', letterSpacing: '0.1em' }}>FINAL</div>
            <div className="text-[52px] font-black leading-none mt-1" style={{ color: 'var(--text-primary)', letterSpacing: '-0.03em' }}>{court.score.a} – {court.score.b}</div>
            <div className="text-[13.5px] mt-1.5" style={{ color: 'var(--text-muted)' }}>{court.score.a === court.score.b ? 'A draw' : `${and(court.score.a > court.score.b ? court.t1 : court.t2)} win`}</div>
            {court.done && state.manage && !fixing && (
              <button type="button" onClick={() => setFixing({ a: String(court.score.a), b: String(court.score.b) })} data-testid="score-fix" className="mt-3 text-[13px] font-bold" style={{ color: 'var(--brand-primary-text)' }}>Change this score</button>
            )}
            {court.done && state.manage && fixing && (
              <div className="mt-3 flex flex-col gap-2" data-testid="score-fix-form">
                <div className="flex items-center justify-center gap-2">
                  <input inputMode="numeric" aria-label={and(court.t1)} value={fixing.a} onChange={e => setFixing({ ...fixing, a: e.target.value.replace(/\D/g, '').slice(0, 3) })} data-testid="fix-1" className="w-20 text-center rounded-xl py-2 text-[22px] font-black" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} />
                  <span style={{ color: 'var(--text-muted)' }}>–</span>
                  <input inputMode="numeric" aria-label={and(court.t2)} value={fixing.b} onChange={e => setFixing({ ...fixing, b: e.target.value.replace(/\D/g, '').slice(0, 3) })} data-testid="fix-2" className="w-20 text-center rounded-xl py-2 text-[22px] font-black" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={fixScore} disabled={saving} data-testid="fix-save" className="rounded-full py-2.5 text-[14px] font-extrabold" style={{ background: 'var(--brand-primary)', color: '#fff' }}>{saving ? 'Saving…' : 'Save score'}</button>
                  <button type="button" onClick={() => setFixing(null)} className="rounded-full py-2.5 text-[14px] font-bold" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }}>Cancel</button>
                </div>
              </div>
            )}
            {court.done && !state.manage && <div className="text-[12px] mt-3" style={{ color: 'var(--text-subtle)' }}>Wrong score? Ask the club team to change it.</div>}
          </div>
        )}
        {state.status === 'completed' ? (
          <div className="rounded-[20px] p-4 text-center font-extrabold" style={{ background: 'var(--lime)', color: '#0b1220' }} data-testid="score-all-done">That was the last round. Well played!</div>
        ) : court && state.round === court.round ? (
          <div className="rounded-[20px] p-4 text-[14px]" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} data-testid="score-waiting">
            {left === 0 ? 'Every court is in. One moment…' : `Waiting for ${left} ${left === 1 ? 'court' : 'courts'} to finish. ${state.round >= state.totalRounds ? 'That’s the last round: the final leaderboard shows as soon as they do.' : `Round ${state.round + 1} is drawn as soon as they do.`}`}
          </div>
        ) : (
          <div className="rounded-[20px] p-4" style={{ background: 'var(--bg-surface)', border: '1.5px solid var(--lime)' }} data-testid="score-next">
            <div className="text-[11px] font-extrabold" style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>ROUND {state.round} IS READY</div>
            {mineNext ? (
              <>
                <div className="text-[16px] font-extrabold mt-1" style={{ color: 'var(--text-primary)' }}>{mineNext.court} · {and(mineNext.t1)} vs {and(mineNext.t2)}</div>
                <Link href={`/tournaments/${tournamentId}/score/${mineNext.matchId}`} className="block text-center rounded-full py-3 mt-3 font-extrabold" style={{ background: 'var(--lime)', color: '#0b1220' }} data-testid="score-next-court">Score your court</Link>
              </>
            ) : others.length ? (
              <div className="flex flex-col gap-2 mt-2">{others.map(c => (
                <Link key={c.matchId} href={`/tournaments/${tournamentId}/score/${c.matchId}`} className="flex justify-between items-center rounded-2xl px-3 py-2.5 text-[14px] font-bold" style={{ background: 'var(--bg-raised)', color: 'var(--text-primary)' }} data-testid="score-next-court">
                  <span>{c.court} · {and(c.t1)} vs {and(c.t2)}</span><span aria-hidden>›</span>
                </Link>))}
              </div>
            ) : <div className="text-[14px] mt-1" style={{ color: 'var(--text-primary)' }}>You're sitting this one out.</div>}
          </div>
        )}
      </>
    ))
  }

  const s = score ?? court.score
  // Only this court's players and the club team keep the score (the server says the same). Anyone else just watches.
  const may = state.manage || court.ids.some(i => state.mine.includes(i))
  const done = isComplete(s, target)
  if (done && keepOn.current) keepOn.current = false
  const played = s.a + s.b
  return shell(`${court.court} · Round ${court.round} of ${state.totalRounds}`, mode === 'voice' && listening ? 'LISTENING' : 'LIVE', (
    <>
      {may && (state.scoring === 'both' || state.scoring === 'voice' || mode === 'voice') && (
        <div className="flex gap-1 rounded-full p-1" style={{ background: 'var(--bg-raised)' }} role="group" aria-label="How to score">
          {(['tap', 'voice'] as Mode[]).map(m => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} data-testid={`mode-${m}`} className="flex-1 rounded-full text-[13px] font-bold"
              style={{ minHeight: 34, background: mode === m ? 'var(--bg-surface)' : 'transparent', color: mode === m ? 'var(--text-primary)' : 'var(--text-muted)' }}>{m === 'tap' ? 'Tap' : 'Voice'}</button>
          ))}
        </div>
      )}

      {mode === 'tap' || !may ? (
        <>
          <button type="button" onClick={() => tap(1)} disabled={done || !may} data-testid="tap-1" className="rounded-[22px] p-4 flex flex-col items-center gap-1 text-white disabled:opacity-90 select-none" style={{ background: BLUE, touchAction: 'manipulation' }}>
            <span className="text-[15px] font-extrabold">{and(court.t1)}</span>
            <span className="text-[76px] font-black leading-none" style={{ letterSpacing: '-0.04em' }} data-testid="score-1">{s.a}</span>
            <span className="text-[11px] font-bold opacity-75">{done || !may ? '' : 'TAP TO ADD A POINT'}</span>
          </button>
          <div>
            <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--bg-raised)' }}><div className="h-full" style={{ width: `${Math.min(100, (played / target) * 100)}%`, background: 'linear-gradient(90deg, #2457c5, var(--lime))' }} /></div>
            <div className="flex justify-between text-[12px] mt-1" style={{ color: 'var(--text-muted)' }}><span data-testid="score-progress">{played} of {target} points</span><span>{done ? 'Match done' : `${target - played} to play`}</span></div>
          </div>
          <button type="button" onClick={() => tap(2)} disabled={done || !may} data-testid="tap-2" className="rounded-[22px] p-4 flex flex-col items-center gap-1 disabled:opacity-90 select-none" style={{ background: 'var(--lime)', color: '#0b1220', touchAction: 'manipulation' }}>
            <span className="text-[15px] font-extrabold">{and(court.t2)}</span>
            <span className="text-[76px] font-black leading-none" style={{ letterSpacing: '-0.04em' }} data-testid="score-2">{s.b}</span>
            <span className="text-[11px] font-bold opacity-75">{done || !may ? '' : 'TAP TO ADD A POINT'}</span>
          </button>
        </>
      ) : (
        <>
          <div className="flex justify-around text-center">
            <div><div className="text-[12px] font-bold" style={{ color: 'var(--text-muted)' }}>{and(court.t1).toUpperCase()}</div><div className="text-[58px] font-black leading-none" style={{ color: 'var(--text-primary)' }} data-testid="score-1">{s.a}</div></div>
            <div className="self-center text-2xl" style={{ color: 'var(--text-muted)' }}>–</div>
            <div><div className="text-[12px] font-bold" style={{ color: 'var(--text-muted)' }}>{and(court.t2).toUpperCase()}</div><div className="text-[58px] font-black leading-none" style={{ color: 'var(--text-primary)' }} data-testid="score-2">{s.b}</div></div>
          </div>
          {heard && (
            <div className="rounded-2xl px-3 py-2.5 text-[14px]" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} data-testid="voice-heard">
              <Glyph name="mic" /> Heard: <b>&ldquo;{heard.text || '…'}&rdquo;</b>
              <div className="font-extrabold mt-1" style={{ color: heard.ok ? 'var(--brand-green)' : 'var(--amber-fill)' }}>{heard.ok ? `✓ ${heard.ok}` : "Didn't catch a score. Try again."}</div>
            </div>
          )}
          {voiceOk ? (
            <>
              <button type="button" onClick={listen} disabled={done} data-testid="voice-mic" aria-label={listening ? 'Stop listening' : 'Say the score'} className="mx-auto grid place-items-center rounded-full text-[46px] disabled:opacity-50"
                style={{ width: 120, height: 120, background: 'var(--lime)', boxShadow: listening ? '0 0 0 14px rgba(212,245,60,.25), 0 0 0 30px rgba(212,245,60,.1)' : '0 0 0 10px rgba(212,245,60,.12)', margin: '8px auto' }}><Glyph name="mic" /></button>
              <p className="text-center text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{listening ? 'Listening · just call out the score. Tap to stop.' : 'Tap once, then call out "15 9", "point Cara" or "undo" as you play'}</p>
              {canSpeak() && (
                <label className="flex items-center justify-center gap-2 text-[13px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                  <input type="checkbox" checked={sayBack} onChange={e => toggleSayBack(e.target.checked)} className="w-4 h-4" data-testid="say-back" /> Say the score back
                </label>
              )}
            </>
          ) : (
            <p className="text-center text-[13px] rounded-2xl p-3" style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }} data-testid="voice-missing">Voice scoring isn&apos;t available in this browser. Use Tap instead.</p>
          )}
        </>
      )}

      {!may && <p className="text-center text-[13px]" style={{ color: 'var(--text-muted)' }} data-testid="score-watching">You&apos;re watching. The players on this court keep the score.</p>}
      {done && may ? (
        <button type="button" onClick={confirm} disabled={saving} data-testid="score-confirm" className="rounded-full py-3.5 font-extrabold text-[15px]" style={{ background: 'var(--lime)', color: '#0b1220' }}>{saving ? 'Saving…' : `Confirm ${s.a} – ${s.b}`}</button>
      ) : null}
      <div className={`grid gap-2 ${may ? 'grid-cols-2' : ''}`}>
        {may && <button type="button" {...whyNot(!history.length && 'Nothing to undo yet', undo)} data-testid="score-undo" className="rounded-full py-2.5 text-[14px] font-bold disabled:opacity-40" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }}>↶ Undo</button>}
        {mode === 'tap' || !may
          ? <button type="button" {...whyNot(!canSpeak() && "Reading the score out isn't available in this browser", () => speak(spokenScore(s)))} data-testid="score-read" className="rounded-full py-2.5 text-[14px] font-bold" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }}><Glyph name="speaker" /> Read score</button>
          : <button type="button" onClick={() => setMode('tap')} className="rounded-full py-2.5 text-[14px] font-bold" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }}>Tap instead</button>}
      </div>
    </>
  ))
}
