'use client'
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
  const { state, reload } = useLive(tournamentId, 2500)
  const court = state?.courts.find(c => c.matchId === matchId) ?? null
  const [score, setScore] = useState<Score | null>(null)
  const [version, setVersion] = useState(0)
  const [history, setHistory] = useState<Score[]>([])
  const [mode, setMode] = useState<Mode>('tap')
  const [heard, setHeard] = useState<{ text: string; ok: string | null } | null>(null)
  const [listening, setListening] = useState(false)
  const [saving, setSaving] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const rec = useRef<any>(null)
  const voiceOk = useMemo(() => typeof window !== 'undefined' && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition), [])
  const target = state?.target ?? 24

  // Take the score from the server when we first load it, or when someone else changed it.
  useEffect(() => {
    if (!court) return
    if (score === null || court.version > version) { setScore(court.score); setVersion(court.version) }
    if (court.done) setConfirmed(true)
  }, [court?.version, court?.done]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (state && score === null) setMode(state.scoring === 'voice' ? 'voice' : 'tap') }, [state?.scoring]) // eslint-disable-line react-hooks/exhaustive-deps

  async function save(next: Score, opts: { undo?: boolean; say?: boolean } = {}) {
    if (!score || !court || saving) return
    if (!validScore(next, target)) { toast.error(`A match is ${target} points in total.`); return }
    const before = score
    setScore(next); setSaving(true)
    try {
      const r = await fetch('/api/tournaments/live', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ matchId, a: next.a, b: next.b, version }) })
      const d = await r.json().catch(() => ({}))
      if (r.ok) {
        setVersion(d.version)
        setHistory(h => (opts.undo ? h.slice(0, -1) : [...h, before].slice(-50)))
        if (opts.say || mode === 'voice') speak(spokenScore(next))
      } else if (r.status === 409 && d.score) {
        setScore(d.score); setVersion(d.version); toast('The score was changed on another phone.')
      } else { setScore(before); toast.error(d.error ?? 'Could not save that point.') }
    } catch { setScore(before); toast.error('No connection. Try that point again.') }
    setSaving(false)
  }
  const tap = (team: 1 | 2) => score && void save(addPoint(score, team, target))
  const undo = () => { const last = history[history.length - 1]; if (last) void save(last, { undo: true }) }

  function listen() {
    if (listening) { rec.current?.stop(); return }
    const r = getRecognizer()
    if (!r || !court) return
    rec.current = r
    r.lang = 'en-NZ'; r.interimResults = false; r.maxAlternatives = 3; r.continuous = false
    r.onresult = (e: any) => {
      const alts: string[] = Array.from(e.results?.[0] ?? []).map((a: any) => a.transcript)
      const names = { one: court.t1, two: court.t2 }
      const said = alts.map(t => ({ t, p: parseSpoken(t, names) })).find(x => x.p) ?? { t: alts[0] ?? '', p: null }
      if (!said.p || !score) { setHeard({ text: said.t, ok: null }); speak("Sorry, I didn't catch that."); return }
      if (said.p.kind === 'undo') { setHeard({ text: said.t, ok: 'Undone' }); undo(); return }
      const next = said.p.kind === 'set' ? said.p.score : addPoint(score, said.p.team, target)
      if (!validScore(next, target)) { setHeard({ text: said.t, ok: null }); speak(`That's more than ${target} points.`); return }
      setHeard({ text: said.t, ok: `${next.a} – ${next.b}` })
      void save(next, { say: true })
    }
    r.onerror = () => { setListening(false); setHeard({ text: '', ok: null }) }
    r.onend = () => setListening(false)
    setListening(true)
    try { r.start() } catch { setListening(false) }
  }

  async function confirm() {
    if (!score || !court) return
    setSaving(true)
    try {
      const r = await fetch('/api/tournament-match-score', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ matchId, team1Score: score.a, team2Score: score.b }) })
      const d = await r.json().catch(() => ({}))
      if (r.ok) { setConfirmed(true); speak(`Score saved. ${spokenScore(score)}.`); void reload() } else toast.error(d.error ?? 'Could not save the score.')
    } catch { toast.error('No connection. Try again.') }
    setSaving(false)
  }

  if (!state) return <div className="text-center py-16 text-sm" style={{ color: 'var(--text-muted)' }}>Loading the court…</div>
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
          </div>
        )}
        {state.status === 'completed' ? (
          <div className="rounded-[20px] p-4 text-center font-extrabold" style={{ background: 'var(--lime)', color: '#0b1220' }} data-testid="score-all-done">That was the last round. Well played!</div>
        ) : court && state.round === court.round ? (
          <div className="rounded-[20px] p-4 text-[14px]" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} data-testid="score-waiting">
            Waiting for {left} {left === 1 ? 'court' : 'courts'} to finish. Round {state.round + 1} is drawn as soon as they do.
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
  const done = isComplete(s, target)
  const played = s.a + s.b
  return shell(`${court.court} · Round ${court.round} of ${state.totalRounds}`, mode === 'voice' && listening ? 'LISTENING' : 'LIVE', (
    <>
      {(state.scoring === 'both' || state.scoring === 'voice' || mode === 'voice') && (
        <div className="flex gap-1 rounded-full p-1" style={{ background: 'var(--bg-raised)' }} role="group" aria-label="How to score">
          {(['tap', 'voice'] as Mode[]).map(m => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} data-testid={`mode-${m}`} className="flex-1 rounded-full text-[13px] font-bold"
              style={{ minHeight: 34, background: mode === m ? 'var(--bg-surface)' : 'transparent', color: mode === m ? 'var(--text-primary)' : 'var(--text-muted)' }}>{m === 'tap' ? 'Tap' : 'Voice'}</button>
          ))}
        </div>
      )}

      {mode === 'tap' ? (
        <>
          <button type="button" onClick={() => tap(1)} disabled={done || saving} data-testid="tap-1" className="rounded-[22px] p-4 flex flex-col items-center gap-1 text-white disabled:opacity-90 select-none" style={{ background: BLUE, touchAction: 'manipulation' }}>
            <span className="text-[15px] font-extrabold">{and(court.t1)}</span>
            <span className="text-[76px] font-black leading-none" style={{ letterSpacing: '-0.04em' }} data-testid="score-1">{s.a}</span>
            <span className="text-[11px] font-bold opacity-75">{done ? '' : 'TAP TO ADD A POINT'}</span>
          </button>
          <div>
            <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--bg-raised)' }}><div className="h-full" style={{ width: `${Math.min(100, (played / target) * 100)}%`, background: 'linear-gradient(90deg, #2457c5, var(--lime))' }} /></div>
            <div className="flex justify-between text-[12px] mt-1" style={{ color: 'var(--text-muted)' }}><span data-testid="score-progress">{played} of {target} points</span><span>{done ? 'Match done' : `${target - played} to play`}</span></div>
          </div>
          <button type="button" onClick={() => tap(2)} disabled={done || saving} data-testid="tap-2" className="rounded-[22px] p-4 flex flex-col items-center gap-1 disabled:opacity-90 select-none" style={{ background: 'var(--lime)', color: '#0b1220', touchAction: 'manipulation' }}>
            <span className="text-[15px] font-extrabold">{and(court.t2)}</span>
            <span className="text-[76px] font-black leading-none" style={{ letterSpacing: '-0.04em' }} data-testid="score-2">{s.b}</span>
            <span className="text-[11px] font-bold opacity-75">{done ? '' : 'TAP TO ADD A POINT'}</span>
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
              🎙️ Heard: <b>&ldquo;{heard.text || '…'}&rdquo;</b>
              <div className="font-extrabold mt-1" style={{ color: heard.ok ? 'var(--brand-green)' : 'var(--amber-fill)' }}>{heard.ok ? `✓ ${heard.ok}` : "Didn't catch a score. Try again."}</div>
            </div>
          )}
          {voiceOk ? (
            <>
              <button type="button" onClick={listen} disabled={done} data-testid="voice-mic" aria-label={listening ? 'Stop listening' : 'Say the score'} className="mx-auto grid place-items-center rounded-full text-[46px] disabled:opacity-50"
                style={{ width: 120, height: 120, background: 'var(--lime)', boxShadow: listening ? '0 0 0 14px rgba(212,245,60,.25), 0 0 0 30px rgba(212,245,60,.1)' : '0 0 0 10px rgba(212,245,60,.12)', margin: '8px auto' }}>🎙️</button>
              <p className="text-center text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{listening ? 'Listening… say the score' : 'Tap and say "15 9", "point Cara" or "undo"'}</p>
            </>
          ) : (
            <p className="text-center text-[13px] rounded-2xl p-3" style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }} data-testid="voice-missing">Voice scoring isn&apos;t available in this browser. Use Tap instead.</p>
          )}
        </>
      )}

      {done ? (
        <button type="button" onClick={confirm} disabled={saving} data-testid="score-confirm" className="rounded-full py-3.5 font-extrabold text-[15px]" style={{ background: 'var(--lime)', color: '#0b1220' }}>{saving ? 'Saving…' : `Confirm ${s.a} – ${s.b}`}</button>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={undo} disabled={!history.length || saving} data-testid="score-undo" className="rounded-full py-2.5 text-[14px] font-bold disabled:opacity-40" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }}>↶ Undo</button>
        {mode === 'tap'
          ? <button type="button" onClick={() => speak(spokenScore(s))} disabled={!canSpeak()} data-testid="score-read" className="rounded-full py-2.5 text-[14px] font-bold disabled:opacity-40" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }}>🔊 Read score</button>
          : <button type="button" onClick={() => setMode('tap')} className="rounded-full py-2.5 text-[14px] font-bold" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }}>Tap instead</button>}
      </div>
    </>
  ))
}
