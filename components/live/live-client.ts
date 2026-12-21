'use client'
// Shared by the scoring screen, the live leaderboard and the club TV: keeps the live state fresh, and speaks.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { LiveState } from '@/lib/americano-live-server'
import { matchDoneText, nextRoundText, roundDoneText, spokenScore } from '@/lib/americano-live'

export function useLive(id: string, everyMs = 3000) {
  const [state, setState] = useState<LiveState | null>(null)
  const [error, setError] = useState(false)
  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/tournaments/live?id=${id}`, { cache: 'no-store' })
      if (r.ok) { setState(await r.json()); setError(false) } else setError(true)
    } catch { setError(true) }
  }, [id])
  useEffect(() => {
    void load()
    const t = setInterval(() => { if (document.visibilityState !== 'hidden') void load() }, everyMs)
    return () => clearInterval(t)
  }, [load, everyMs])
  return { state, setState, reload: load, error }
}

export const canSpeak = (): boolean => typeof window !== 'undefined' && 'speechSynthesis' in window
export function speak(text: string) {
  if (!canSpeak()) return
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'en-NZ'; u.rate = 1
  window.speechSynthesis.speak(u)
}

export type ReadOuts = { results: boolean; next: boolean; points: boolean }
export const DEFAULT_READOUTS: ReadOuts = { results: true, next: true, points: false }

// What changed since the last look, as words to read out.
export function announcements(prev: LiveState | null, now: LiveState, on: ReadOuts): string[] {
  if (!prev || prev.id !== now.id) return []
  const out: string[] = []
  const firstRows = now.rows.map(r => ({ ...r, name: now.firstNames[r.id] ?? r.name.split(' ')[0] }))
  if (now.round === prev.round) {
    for (const c of now.courts) {
      const was = prev.courts.find(p => p.matchId === c.matchId)
      if (!was) continue
      if (on.points && !c.done && (c.score.a !== was.score.a || c.score.b !== was.score.b)) out.push(`${c.court}: ${spokenScore(c.score)}`)
      if (on.results && c.done && !was.done) out.push(matchDoneText(c.court, c.f1, c.f2, c.score))
    }
  }
  const prevDone = prev.courts.length > 0 && prev.courts.every(c => c.done)
  const roundOver = now.round > prev.round || (now.status === 'completed' && prev.status !== 'completed')
  if (on.results && roundOver && !prevDone) out.push(roundDoneText(prev.round, firstRows, now.status === 'completed'))
  if (on.next && now.round > prev.round && now.courts.length) {
    const sittingFirst = now.sitting.map(n => n.split(' ')[0])
    out.push(nextRoundText(now.round, now.courts.map(c => ({ court: c.court, t1: c.f1, t2: c.f2 })), sittingFirst))
  }
  return out
}

// Reads out what changes, once switched on (browsers only allow sound after a tap).
export function useAnnouncer(state: LiveState | null, key: string) {
  const [on, setOn] = useState(false)
  const [what, setWhat] = useState<ReadOuts>(DEFAULT_READOUTS)
  const prev = useRef<LiveState | null>(null)
  useEffect(() => {
    try { const s = localStorage.getItem(key); if (s) setWhat({ ...DEFAULT_READOUTS, ...JSON.parse(s) }) } catch { /* defaults */ }
  }, [key])
  const save = (w: ReadOuts) => { setWhat(w); try { localStorage.setItem(key, JSON.stringify(w)) } catch { /* fine */ } }
  useEffect(() => {
    if (!state) return
    if (on) for (const line of announcements(prev.current, state, what)) speak(line)
    prev.current = state
  }, [state, on, what])
  const start = () => { setOn(true); speak('Read-outs are on.') }
  const stop = () => { setOn(false); if (canSpeak()) window.speechSynthesis.cancel() }
  return { on, start, stop, what, save }
}
