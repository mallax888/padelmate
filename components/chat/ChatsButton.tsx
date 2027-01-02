'use client'
// The way to Chats (every game's chat in one list, /chat), with a lime count of new messages: a button at the top of the
// side menu on a computer, and a pill beside the tabs on My bookings on a phone.
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Bubble } from '@/components/chat/ChatButton'

// New messages across all your games. Asked again on each page, when you come back to the tab, and once a chat is read.
export function useChatsUnread(where: 'computer' | 'phone'): number {
  const [n, setN] = useState(0)
  const pathname = usePathname()
  useEffect(() => {
    if (window.matchMedia('(min-width: 768px)').matches !== (where === 'computer')) return // it isn't on screen, so don't ask
    let live = true
    const ask = async () => {
      if (document.visibilityState === 'hidden') return
      const d = await fetch('/api/chat/unread', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null)
      if (live && d && typeof d.total === 'number') setN(d.total)
    }
    ask()
    document.addEventListener('visibilitychange', ask); window.addEventListener('padelmate:chat-read', ask)
    return () => { live = false; document.removeEventListener('visibilitychange', ask); window.removeEventListener('padelmate:chat-read', ask) }
  }, [pathname, where])
  return n
}

export default function ChatsButton() {
  const n = useChatsUnread('computer')
  const on = usePathname() === '/chat'
  return (
    <Link href="/chat" data-testid="sidebar-chats" title="Chats" aria-label={n ? `Chats, ${n} new` : 'Chats'} aria-current={on ? 'page' : undefined} className="sidebar-top-btn"
      style={on ? { background: 'var(--today-block-bg)' } : undefined}>
      <Bubble size={19} />
      {n > 0 && <span data-testid="sidebar-chats-count" className="sidebar-top-count" style={{ background: 'var(--lime)', color: '#14181d' }}>{n > 9 ? '9+' : n}</span>}
    </Link>
  )
}

export function ChatsPill() {
  const n = useChatsUnread('phone')
  return (
    <Link href="/chat" data-testid="chats-pill" aria-label={n ? `Chats, ${n} new` : 'Chats'} className="md:hidden ml-auto inline-flex items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-extrabold whitespace-nowrap"
      style={{ minHeight: 42, background: 'var(--bg-surface)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}>
      <span className="max-[359px]:hidden"><Bubble size={16} /></span>Chats
      {n > 0 && <span data-testid="chats-pill-count" className="inline-flex items-center justify-center rounded-full text-[11.5px] font-black" style={{ minWidth: 20, height: 20, padding: '0 5px', background: 'var(--lime)', color: '#14181d' }}>{n > 9 ? '9+' : n}</span>}
    </Link>
  )
}
