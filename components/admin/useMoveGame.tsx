'use client'
// Moving a game, from the Board or from Bookings: the move itself, the few seconds to undo it, then telling the players.
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { fmtClock } from '@/lib/clock'
import { formatDateCompact } from '@/lib/utils'
import { TELL_AFTER_MS, UNDO_MS, sameSpot, type Spot } from '@/lib/spot'
import { toMinutes, type WeekHours } from '@/lib/venue-hours'
import { venueClock } from '@/lib/today'
import { walkInName } from '@/lib/walk-in'
import MoveSheet from '@/components/admin/MoveSheet'

// The club's own clock in minutes, so what is left of today is right wherever the manager is. `start` is the server's
// reading, so the first paint already agrees; the browser keeps it ticking.
export function useClubNow(venueSlug: string | null, start = 0): number {
  const [now, setNow] = useState(start)
  useEffect(() => { if (!venueSlug) return; const tick = () => setNow(venueClock(venueSlug, Date.now()).minutes); tick(); const t = setInterval(tick, 60000); return () => clearInterval(t) }, [venueSlug])
  return now
}

export function useMoveGame({ bookings, courts, today, clubNow, week, onMoved }: { bookings: any[]; courts: { id: string; name: string; type?: string | null }[]; today: string; clubNow: number; week: WeekHours; onMoved?: (to: Spot) => void }) {
  const router = useRouter()
  const [moving, setMoving] = useState(false)
  // Every move from the Board (dragged on a computer, or picked from the list) can be undone for a few seconds; only then
  // are the players told. Moving the same game again inside that time still counts from where it first was.
  const [movingGame, setMovingGame] = useState<string | null>(null)
  const lastMove = useRef<{ id: string; was: Spot; at: number } | null>(null)
  const spotOf = (b: any): Spot => ({ date: b.date, start: b.start_time.slice(0, 5), courtId: b.court_id })
  const putAt = async (bookingId: string, to: Spot): Promise<boolean> => {
    setMoving(true)
    const res = await fetch('/api/admin/reschedule-booking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId, newDate: to.date, newCourtId: to.courtId, newStartTime: to.start, quiet: true }) }).catch(() => null)
    const data = res ? await res.json().catch(() => ({})) : {}
    setMoving(false)
    if (!res?.ok) { toast.error(data.error ?? 'Could not move that game. Check your connection and try again.'); return false }
    if (data.racketsShort > 0) toast(`They hired ${data.racketsShort} ${data.racketsShort === 1 ? 'racket' : 'rackets'}, and there aren\u2019t enough free then. Keep some aside for them.`, { id: `rackets-${bookingId}`, duration: 9000 })
    else toast.dismiss(`rackets-${bookingId}`)
    router.refresh()
    return true
  }
  const announceMove = async (bookingId: string, from: Spot, to: Spot, players: boolean): Promise<boolean> => {
    if (!await putAt(bookingId, to)) return false
    const prev = lastMove.current, at = Date.now(), was = prev && prev.id === bookingId && at - prev.at < TELL_AFTER_MS ? prev.was : from
    lastMove.current = { id: bookingId, was, at }
    const id = `moved-${bookingId}`, court = courts.find((c: any) => c.id === to.courtId)?.name ?? 'the new court'
    // Put back where it started before anyone heard: there is nothing to tell.
    const tell = !sameSpot(was, to)
    const undo = async () => {
      toast.dismiss(id)
      // The message can stay up longer than the time to undo (resting on it holds it open). After that it is a new move.
      if (tell && Date.now() - at > UNDO_MS + 1000) { await announceMove(bookingId, to, was, players); return }
      if (await putAt(bookingId, was)) { lastMove.current = null; toast.success(tell && players ? 'Put back. Nobody was told.' : 'Put back') }
    }
    toast(<span className="flex items-center gap-3" data-testid="moved-toast">
      <span><b className="block text-[14px] font-extrabold">Moved to {court}, {to.date === from.date ? '' : `${formatDateCompact(to.date)}, `}{fmtClock(to.start)}</b>{tell && players && <span className="block text-[12px]" style={{ color: 'var(--text-muted)' }}>We tell the players in a few seconds</span>}</span>
      <button type="button" data-testid="undo-move" onClick={undo} className="text-[13.5px] font-extrabold px-2 shrink-0" style={{ minHeight: 44, color: 'var(--label-blue)' }}>Undo</button>
    </span>, { id, duration: UNDO_MS })
    if (!tell) return true
    // Also tells anyone waiting for the time it left. Sent straight away and finished by the server, so closing the app doesn't stop the players being told.
    fetch('/api/admin/reschedule-booking/tell', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId, was, to }) })
      .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error); if (d.told > 0) toast.success(`${d.told} ${d.told === 1 ? 'player' : 'players'} told`) })
      .catch(() => { if (players && lastMove.current?.at === at) toast.error('The game moved, but we could not tell the players. Please let them know.') })
    return true
  }
  const moveBooking = async (bookingId: string, changes: { newDate?: string; newCourtId?: string; newStartTime?: string }): Promise<boolean> => {
    const b = bookings.find((x: any) => x.id === bookingId)
    if (!b) return false
    const here = spotOf(b), to: Spot = { date: changes.newDate ?? here.date, start: (changes.newStartTime ?? here.start).slice(0, 5), courtId: changes.newCourtId ?? here.courtId }
    return sameSpot(here, to) ? false : announceMove(bookingId, here, to, b.status !== 'blocked' && !walkInName(b.notes))
  }
  const gameToMove = movingGame ? bookings.find((b: any) => b.id === movingGame) : null
  // A game that is over stays where it was.
  const canMove = (id: string) => { const b = bookings.find((x: any) => x.id === id); return !!b && b.status !== 'cancelled' && (b.date > today || (b.date === today && (b.end_time <= b.start_time || toMinutes(b.end_time) > clubNow))) }
  // The list of free courts and times, while a game is being moved.
  const sheet = gameToMove && (
    <MoveSheet key={gameToMove.id} booking={gameToMove} who={gameToMove.status === 'blocked' ? 'Blocked time' : gameToMove.profiles?.full_name ?? 'This game'} courts={courts} bookings={bookings} week={week} today={today} nowMin={clubNow} busy={moving} onClose={() => setMovingGame(null)}
      onMove={async to => { if (await moveBooking(gameToMove.id, { newDate: to.date, newCourtId: to.courtId, newStartTime: to.start })) { setMovingGame(null); onMoved?.(to) } }} />
  )
  return { moving, moveBooking, canMove, start: setMovingGame, sheet }
}
