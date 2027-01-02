'use client'
// "Chat" on a game, with a lime count of new messages. One request per page fetches the counts for every Chat button
// on it (the buttons register their game, and the first paint after that asks once).
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { BAR_PART } from '@/components/booking/GameButtons'

const wanted = new Set<string>()
const known: Record<string, number> = {}
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout> | null = null
function ask(id: string) {
  wanted.add(id)
  if (timer) return
  timer = setTimeout(async () => {
    timer = null
    const ids = Array.from(wanted).filter(x => !(x in known))
    if (!ids.length) return
    const res = await fetch(`/api/chat/unread?ids=${ids.join(',')}`, { cache: 'no-store' }).catch(() => null)
    const d = await res?.json().catch(() => null)
    for (const x of ids) known[x] = d?.counts?.[x] ?? 0
    listeners.forEach(f => f())
  }, 60)
}

export const Bubble = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M20 11.5c0 4.1-3.6 7.5-8 7.5-1.2 0-2.4-.2-3.4-.7L4 19.5l1.3-3.6C4.5 14.7 4 13.2 4 11.5 4 7.4 7.6 4 12 4s8 3.4 8 7.5z" />
    <circle cx="8.5" cy="11.5" r="1" fill="currentColor" stroke="none" /><circle cx="12" cy="11.5" r="1" fill="currentColor" stroke="none" /><circle cx="15.5" cy="11.5" r="1" fill="currentColor" stroke="none" />
  </svg>
)

// `compact`: in a FitRow, the word drops (icon only) when the row has no room for it.
export default function ChatButton({ bookingId, onTicket = false, full = false, compact = false, quiet = false, bar = false, minHeight = 40, testId = 'chat-button' }: { bookingId: string; onTicket?: boolean; full?: boolean; compact?: boolean; quiet?: boolean; /** One part of GameBar. */ bar?: boolean; minHeight?: number; testId?: string }) {
  const [n, setN] = useState(known[bookingId] ?? 0)
  useEffect(() => {
    const f = () => setN(known[bookingId] ?? 0)
    listeners.add(f); ask(bookingId); f()
    return () => { listeners.delete(f) }
  }, [bookingId])
  return (
    <Link href={`/chat/${bookingId}`} data-testid={testId} onClick={e => e.stopPropagation()} aria-label={n ? `Chat, ${n} new` : 'Chat'}
      className={bar ? BAR_PART.className : `relative inline-flex items-center justify-center gap-[7px] text-[13px] font-extrabold rounded-full whitespace-nowrap shrink-0 ${full ? 'w-full px-3' : compact ? 'px-2.5' : 'px-4'}`}
      style={bar ? BAR_PART.style : onTicket
        // On the blue ticket: a see-through pill with a white bubble and the word, like Edit beside it.
        ? { minHeight, background: 'rgba(255,255,255,.16)', color: '#ffffff', border: '1px solid rgba(255,255,255,.3)' }
        : quiet
        // Beside a Pay button, so Pay is the one solid blue button: a blue outline.
        ? { minHeight, background: 'var(--chat-quiet-bg)', color: 'var(--chat-quiet-fg)', border: '1.5px solid var(--chat-quiet-edge)' }
        : { minHeight, background: 'var(--brand-primary)', color: '#ffffff', border: '1.5px solid var(--brand-primary)' }}>
      <span className="inline-flex"><Bubble size={bar ? 20 : 16} /></span><span className={compact ? 'fit-word' : ''}>Chat</span>
      {n > 0 && (
        <span className={`absolute ${bar ? 'top-1.5 left-1/2 ml-2' : '-top-2 -right-1.5'} min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-black flex items-center justify-center`} data-testid="chat-unread"
          style={{ background: 'var(--lime)', color: '#14181d', boxShadow: '0 0 0 2px var(--bg-base)' }}>{n > 9 ? '9+' : n}</span>
      )}
    </Link>
  )
}

// Just the count, for a closed booking row (which is itself a button): "💬 2" in lime when there are new messages.
export function ChatUnread({ bookingId }: { bookingId: string }) {
  const [n, setN] = useState(known[bookingId] ?? 0)
  useEffect(() => {
    const f = () => setN(known[bookingId] ?? 0)
    listeners.add(f); ask(bookingId); f()
    return () => { listeners.delete(f) }
  }, [bookingId])
  if (!n) return null
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-black rounded-full px-2 py-0.5 whitespace-nowrap" data-testid="booking-chat-unread"
      aria-label={`${n} new chat ${n === 1 ? 'message' : 'messages'}`} style={{ background: 'var(--lime)', color: '#14181d' }}>
      <Bubble />{n > 9 ? '9+' : n}
    </span>
  )
}
