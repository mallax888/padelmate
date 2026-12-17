'use client'
// "Chat" on a game, with a lime count of new messages. One request per page fetches the counts for every Chat button
// on it (the buttons register their game, and the first paint after that asks once).
import Link from 'next/link'
import { useEffect, useState } from 'react'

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

const Bubble = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5A8 8 0 1 1 21 12z" />
  </svg>
)

// `compact`: just the icon on the narrowest phones (under 380px), where a row has no room for the word.
export default function ChatButton({ bookingId, onTicket = false, full = false, compact = false, quiet = false, minHeight = 40, testId = 'chat-button' }: { bookingId: string; onTicket?: boolean; full?: boolean; compact?: boolean; quiet?: boolean; minHeight?: number; testId?: string }) {
  const [n, setN] = useState(known[bookingId] ?? 0)
  useEffect(() => {
    const f = () => setN(known[bookingId] ?? 0)
    listeners.add(f); ask(bookingId); f()
    return () => { listeners.delete(f) }
  }, [bookingId])
  return (
    <Link href={`/chat/${bookingId}`} data-testid={testId} onClick={e => e.stopPropagation()} aria-label={n ? `Chat, ${n} new` : 'Chat'}
      className={`relative inline-flex items-center justify-center gap-[7px] text-[13px] font-extrabold rounded-full whitespace-nowrap shrink-0 ${full ? 'w-full px-3' : compact ? 'px-3 max-[379px]:px-2.5' : 'px-4'}`}
      style={onTicket
        ? { minHeight, background: '#ffffff', color: 'var(--brand-primary)', border: '1.5px solid #ffffff' }
        : quiet
        // Beside a Pay button: the same outlined look as Directions and Calendar, so Pay is the one blue button.
        ? { minHeight, background: 'transparent', color: 'var(--text-primary)', border: '1.5px solid var(--border)' }
        : { minHeight, background: 'var(--brand-primary)', color: '#ffffff', border: '1.5px solid var(--brand-primary)' }}>
      <Bubble /><span className={compact ? 'max-[379px]:hidden' : ''}>Chat</span>
      {n > 0 && (
        <span className="absolute -top-2 -right-1.5 min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-black flex items-center justify-center" data-testid="chat-unread"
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
