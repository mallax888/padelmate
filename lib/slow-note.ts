'use client'
// A pop-up that needs something from the club first comes up once, complete, instead of opening small and growing. This
// says what's happening in the meantime, but only when it takes long enough to notice.
import { useEffect } from 'react'
import toast from 'react-hot-toast'

export function useSlowNote(waiting: boolean, words: string) {
  useEffect(() => {
    if (!waiting) return
    let id: string | undefined
    const t = setTimeout(() => { id = toast.loading(words) }, 400)
    return () => { clearTimeout(t); if (id) toast.dismiss(id) }
  }, [waiting, words])
}
