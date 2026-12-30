'use client'
// "Are you sure?" in the app's own Sheet, instead of the browser's grey box (which looks foreign and shows the web
// address). Call ask({...}) from anywhere on the page: it resolves true when the action is pressed, false otherwise.
// <AskHost /> is mounted once, in the root layout.
import { useEffect, useState } from 'react'
import Sheet from '@/components/ui/Sheet'

export type AskOptions = { title: string; body?: string; action: string; keep?: string }
type Pending = AskOptions & { resolve: (yes: boolean) => void }

let show: ((p: Pending) => void) | null = null

export function ask(opts: AskOptions): Promise<boolean> {
  return new Promise(resolve => {
    if (!show) { resolve(typeof window !== 'undefined' && window.confirm([opts.title, opts.body].filter(Boolean).join('\n\n'))); return }
    show({ ...opts, resolve })
  })
}

export default function AskHost() {
  const [p, setP] = useState<Pending | null>(null)
  useEffect(() => { show = setP; return () => { show = null } }, [])
  if (!p) return null
  const finish = (yes: boolean) => { p.resolve(yes); setP(null) }
  return (
    <Sheet title={p.title} action={p.action} cancelText={p.keep ?? 'Go back'} testId="ask" onClose={() => finish(false)} onAction={() => finish(true)}>
      {p.body && <p className="text-[14px] mt-3 leading-relaxed whitespace-pre-line" style={{ color: 'var(--text-muted)' }} data-testid="ask-body">{p.body}</p>}
    </Sheet>
  )
}
