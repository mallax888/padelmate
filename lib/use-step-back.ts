'use client'
// Step-by-step forms (booking, a new tournament, a lesson, adding a result by hand): Back goes to the step before, on
// the Back button in the app, the phone's own Back and a swipe, instead of leaving the whole form. Each step forward
// adds one to the history; going back to an earlier step any other way (tapping Change) takes the extra ones off again.
import { useEffect, useRef } from 'react'

const EVENT = 'pt:steps'
let open = 0 // steps there are to go back through on this page; 0 = Back leaves the page
export const stepsOpen = (): number => open
export const onSteps = (fn: (n: number) => void): (() => void) => {
  const h = () => fn(open)
  window.addEventListener(EVENT, h); h()
  return () => window.removeEventListener(EVENT, h)
}
const say = (n: number) => { if (n !== open) { open = n; window.dispatchEvent(new Event(EVENT)) } }
const depthNow = (): number => Number(window.history.state?.ptStep) || 0

// `index` grows with each step; `goTo` shows the step with that index. `hidden`: something over the form has its own Back.
export function useStepBack(index: number, goTo: (index: number) => void, hidden = false) {
  const stack = useRef<number[]>([index]), offset = useRef<number | null>(null), skip = useRef(0)
  const go = useRef(goTo); go.current = goTo
  const quiet = useRef(hidden); quiet.current = hidden
  const tell = () => say(quiet.current ? 0 : stack.current.length - 1)

  useEffect(() => {
    if (offset.current === null) offset.current = depthNow()
    const s = stack.current
    if (index > s[s.length - 1]) {
      s.push(index)
      try { window.history.pushState({ ...(window.history.state || {}), ptPanel: undefined, ptStep: offset.current + s.length - 1 }, '') } catch { s.pop(); s[s.length - 1] = index }
    } else if (index < s[s.length - 1]) {
      let n = 0
      while (s.length > 1 && s[s.length - 1] > index && s[s.length - 2] >= index) { s.pop(); n++ }
      s[s.length - 1] = index
      if (n > 0) { skip.current++; try { window.history.go(-n) } catch { skip.current-- } }
    }
    tell()
  }, [index]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(tell, [hidden]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onPop = () => {
      if (skip.current > 0) { skip.current--; return }
      const base = offset.current ?? 0, s = stack.current, d = depthNow()
      if (d < base) { offset.current = d; window.history.back(); return } // steps left over from an earlier visit to this form
      const at = d - base
      if (at >= s.length - 1) return // something laid over this step closed: stay
      s.length = at + 1; tell(); go.current(s[at])
    }
    window.addEventListener('popstate', onPop)
    return () => { window.removeEventListener('popstate', onPop); say(0) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
}
