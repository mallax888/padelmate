'use client'
// Keeps your place on a page: the tab, the search or the row you had open is as you left it when Back brings you here
// again. It is noted on this step of the browser's history at each tap, so only coming back finds it; opening the page
// any other way starts fresh. Used like useState, with a name for what is being kept.
import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect

export function usePlace<T>(name: string, start: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(start), now = useRef(value)
  now.current = value
  useBeforePaint(() => {
    const was = window.history.state?.ptPlace
    if (was && name in was) setValue(() => was[name])
    const keep = () => {
      try {
        const s = window.history.state || {}
        if (!Object.is(s.ptPlace?.[name], now.current)) window.history.replaceState({ ...s, ptPlace: { ...s.ptPlace, [name]: now.current } }, '')
      } catch {}
    }
    document.addEventListener('click', keep, true)
    return () => document.removeEventListener('click', keep, true)
  }, [name])
  return [value, setValue]
}
