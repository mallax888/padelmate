'use client'
// Chats, at the top of the side menu on a computer: every game's chat in one list (/chat), with a lime count of new messages.
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Bubble } from '@/components/chat/ChatButton'

// New messages across all your games. Asked again on each page, when you come back to the tab, and once a chat is read.
export function useChatsUnread(from = 0): number {
  const [n, setN] = useState(0)
  const pathname = usePathname()
  useEffect(() => {
    if (from && !window.matchMedia(`(min-width: ${from}px)`).matches) return // it isn't on screen, so don't ask
    let live = true
    const ask = async () => {
      if (document.visibilityState === 'hidden') return
      const d = await fetch('/api/chat/unread', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null)
      if (live && d && typeof d.total === 'number') setN(d.total)
    }
    ask()
    document.addEventListener('visibilitychange', ask); window.addEventListener('padelmate:chat-read', ask)
    return () => { live = false; document.removeEventListener('visibilitychange', ask); window.removeEventListener('padelmate:chat-read', ask) }
  }, [pathname, from])
  return n
}

export default function ChatsButton() {
  const n = useChatsUnread(768)
  const on = usePathname() === '/chat'
  return (
    <Link href="/chat" data-testid="sidebar-chats" title="Chats" aria-label={n ? `Chats, ${n} new` : 'Chats'} aria-current={on ? 'page' : undefined} className="sidebar-top-btn"
      style={on ? { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)' } : undefined}>
      <Bubble size={19} />
      {n > 0 && <span data-testid="sidebar-chats-count" className="sidebar-top-count" style={{ background: 'var(--lime)', color: '#14181d' }}>{n > 9 ? '9+' : n}</span>}
    </Link>
  )
}
