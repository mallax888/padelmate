'use client'
// Back to the booking you were in: tap Chat (or anything else that leaves My bookings) inside an opened booking and Back
// opens that booking again, at the same height on the screen. The note is kept on this step of the browser's history, so
// only coming back to it finds it; opening My bookings any other way still starts with everything closed.
export type OpenNote = { id: string; top: number }

export function noteOpen(note: OpenNote, hasStep: boolean) {
  try { window.history.replaceState({ ...(window.history.state || {}), ...(hasStep ? { ptPanel: true } : {}), ptOpen: note }, '') } catch {}
}
/** The note on this step, if there is one. Changes nothing, so it can be read while drawing. */
export function readNote(): OpenNote | null {
  try { const n = window.history.state?.ptOpen; return n?.id ? { id: String(n.id), top: Number(n.top) || 0 } : null } catch { return null }
}
/** It is used once, so a later refresh starts with everything closed. */
export function clearNote() {
  try { const { ptOpen, ...rest } = window.history.state || {}; if (ptOpen) window.history.replaceState(rest, '') } catch {}
}
/** Keeps the booking at the height it was while the page settles, unless the person starts moving it. */
export function holdAt(id: string, top: number, ms = 700): () => void {
  let frame = 0
  const until = performance.now() + ms, moves = ['touchstart', 'wheel', 'keydown', 'pointerdown'] as const
  const stop = () => { cancelAnimationFrame(frame); moves.forEach(m => window.removeEventListener(m, stop)) }
  const look = () => {
    const off = (document.getElementById(id)?.getBoundingClientRect().top ?? top) - top
    if (Math.abs(off) > 1) window.scrollBy({ top: off, behavior: 'instant' as ScrollBehavior })
    if (performance.now() < until) frame = requestAnimationFrame(look); else stop()
  }
  moves.forEach(m => window.addEventListener(m, stop, { passive: true }))
  frame = requestAnimationFrame(look)
  return stop
}
