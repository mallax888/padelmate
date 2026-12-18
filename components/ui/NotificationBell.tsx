'use client'

import { useState, useEffect, useLayoutEffect, useRef, useId, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { browserClient } from '@/lib/supabase-lazy'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { useBackCloses } from '@/lib/use-back-closes'

type Notification = {
  id: string
  type: string
  message: string
  read: boolean
  created_at: string
}

export default function NotificationBell({ userId, panelPosition = 'top-right' }: { userId: string; panelPosition?: 'top-right' | 'flyout' }) {
  const router = useRouter()
  const channelId = useId()
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [open, setOpen] = useState(false)
  const closeToGo = useBackCloses(open, () => setOpen(false))
  const [filter, setFilter] = useState<'all' | 'money' | 'games'>('all')
  // Opening the panel marks everything read; the ones that were new keep their blue dot while it stays open.
  const [freshIds, setFreshIds] = useState<Set<string>>(new Set())
  const [flyoutCoords, setFlyoutCoords] = useState<{ left: number; bottom?: number; top?: number } | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const unread = notifications.filter(n => !n.read).length
  const hasRead = notifications.some(n => n.read)

  const fetchNotifications = useCallback(async () => {
    const { data } = await (await browserClient())
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20)
    if (data) setNotifications(data)
  }, [userId])

  useEffect(() => {
    fetchNotifications()

    // Real-time subscription — channel name must be unique per mounted instance:
    // the sidebar layout can render this component twice at once (mobile bar +
    // desktop sidebar, swapped via CSS not unmounting), and Supabase's browser
    // client is a singleton that reuses any existing channel with the same name,
    // so a shared name throws when the second instance tries to attach its listener.
    // The client loads just after the page shows (lib/supabase-lazy).
    let alive = true
    let stop = () => {}
    browserClient().then(supabase => {
      if (!alive) return
      const channel = supabase
        .channel(`notifications:${channelId}`)
        .on('postgres_changes', {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        }, () => fetchNotifications())
        .subscribe()

      stop = () => { supabase.removeChannel(channel) }
    })
    return () => { alive = false; stop() }
  }, [userId, channelId, fetchNotifications])

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const target = e.target as Node
      if (ref.current?.contains(target)) return
      if (panelRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // The sidebar is a vertical-scroll container, which per the CSS spec forces
  // it to clip horizontally too — an inline flyout panel would get cut off and
  // scrollable instead of floating over the page. Portal it to <body> and
  // position it with fixed coordinates (anchored past the sidebar's right
  // edge) so it escapes that clipping entirely.
  useLayoutEffect(() => {
    if (!open || panelPosition !== 'flyout' || !ref.current) {
      setFlyoutCoords(null)
      return
    }
    const buttonRect = ref.current.getBoundingClientRect()
    const asideRect = ref.current.closest('aside')?.getBoundingClientRect()
    // A bell near the top of the sidebar opens downward from it; one near the bottom opens upward.
    const high = buttonRect.top < window.innerHeight / 2
    setFlyoutCoords(high
      ? { left: (asideRect?.right ?? buttonRect.right) + 8, top: buttonRect.top }
      : { left: (asideRect?.right ?? buttonRect.right) + 8, bottom: window.innerHeight - buttonRect.bottom })
  }, [open, panelPosition])

  const markAllRead = async () => {
    await (await browserClient())
      .from('notifications')
      .update({ read: true })
      .eq('user_id', userId)
      .eq('read', false)
    setNotifications(prev => prev.map(n => ({ ...n, read: true })))
  }

  const markRead = async (id: string) => {
    await (await browserClient())
      .from('notifications')
      .update({ read: true })
      .eq('id', id)
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n))
  }

  const deleteNotification = async (id: string) => {
    // With RLS enabled but no DELETE policy, Postgres silently deletes zero
    // rows instead of erroring -- .select() lets us tell "deleted" apart from
    // "blocked" so the UI doesn't optimistically clear a row that's still
    // sitting in the database (it would just reappear on next fetch).
    const { data, error } = await (await browserClient()).from('notifications').delete().eq('id', id).select('id')
    if (error || !data || data.length === 0) {
      toast.error('Could not delete notification')
      return
    }
    setNotifications(prev => prev.filter(n => n.id !== id))
  }

  const clearRead = async () => {
    const { data, error } = await (await browserClient())
      .from('notifications')
      .delete()
      .eq('user_id', userId)
      .eq('read', true)
      .select('id')
    if (error) {
      toast.error('Could not clear notifications')
      return
    }
    const deletedIds = new Set((data ?? []).map(n => n.id))
    const left = notifications.filter(n => !deletedIds.has(n.id)).length
    setNotifications(prev => prev.filter(n => !deletedIds.has(n.id)))
    // Nothing left: show "all caught up" for a moment, then close.
    if (left === 0) setTimeout(() => setOpen(false), 1200)
  }

  const timeAgo = (dateStr: string) => {
    const diff = Date.now() - new Date(dateStr).getTime()
    const mins = Math.floor(diff / 60000)
    const hours = Math.floor(mins / 60)
    const days = Math.floor(hours / 24)
    if (days > 0) return `${days}d ago`
    if (hours > 0) return `${hours}h ago`
    if (mins > 0) return `${mins}m ago`
    return 'just now'
  }

  // Where a notification takes you: a free court opens the booking flow, a regular
  // needing payment (or released) opens My bookings, everything else the game finder.
  const destinationFor = (type: string) =>
    type.startsWith('chat:') ? `/chat/${type.slice(5)}`
    : type.startsWith('game:') ? `/find-a-game/match/${type.slice(5)}`
    : type === 'chat_report' ? '/admin/today'
    : type.startsWith('league_') ? '/leagues'
    : type === 'club_open' ? '/book'
    : type === 'waitlist_open' ? '/book?wl=1'
    : type === 'court_offer' ? '/book?offer=1'
    : type === 'last_minute' ? '/book'
    : type === 'result_confirm' || type === 'result_rejected' ? '/home'
    : type === 'result_confirmed' ? '/record-match'
    : type === 'weekly_offer' ? '/book'
    : type === 'idea_suggestion' ? '/admin/suggestions'
    : type === 'referral_credit' ? '/gift'
    : type === 'club_announcement' ? '/home'
    : type === 'monthly_report' ? '/admin/report'
    : type === 'briefing' ? '/admin/today'
    : type === 'regular_created' || type === 'regular_payment' || type === 'booking_released' || type === 'share_cover_due' || type === 'share_covered' ? '/mybookings'
    : '/find-a-game'

  // What kind of thing it is: the tile's colour and mark, and which filter it falls under.
  const kindOf = (type: string): { tone: 'paid' | 'todo' | 'game' | 'news'; mark: string; group: 'money' | 'games' | 'other' } => {
    if (type === 'share_covered' || type === 'split_paid' || type === 'invite_joined' || type === 'join_accepted') return { tone: 'paid', mark: type === 'join_accepted' ? '✓' : '$', group: type === 'join_accepted' ? 'games' : 'money' }
    if (/split|share_cover_due|regular_payment|booking_released/.test(type)) return { tone: 'todo', mark: '!', group: 'money' }
    if (type.startsWith('chat:')) return { tone: 'game', mark: '💬', group: 'games' }
    if (type.startsWith('game:')) return { tone: 'game', mark: '★', group: 'games' }
    if (type === 'chat_report') return { tone: 'todo', mark: '!', group: 'other' }
    if (type === 'join_request') return { tone: 'todo', mark: '?', group: 'games' }
    if (type === 'club_open') return { tone: 'paid', mark: '★', group: 'games' }
    if (/ladder|challenge/.test(type)) return { tone: 'game', mark: '↑', group: 'games' }
    if (/tournament|match_full|match/.test(type)) return { tone: 'game', mark: '★', group: 'games' }
    if (type === 'referral_credit') return { tone: 'paid', mark: '$', group: 'money' }
    if (type === 'result_confirm' || type === 'result_rejected') return { tone: 'todo', mark: '?', group: 'games' }
    if (type === 'result_confirmed') return { tone: 'paid', mark: '✓', group: 'games' }
    if (/court_offer|last_minute|weekly_offer|waitlist|reschedul|regular_created/.test(type)) return { tone: 'game', mark: '◷', group: 'other' }
    return { tone: 'news', mark: 'i', group: 'other' }
  }
  const TONE = {
    paid: { background: 'rgba(34,176,108,.18)', color: '#22b06c' },
    todo: { background: 'rgba(245,158,11,.18)', color: 'var(--busy-amber)' },
    game: { background: 'rgba(59,130,246,.18)', color: 'var(--label-blue)' },
    news: { background: 'var(--bg-raised)', color: 'var(--text-muted)' },
  } as const
  const shown = notifications.filter(n => filter === 'all' || kindOf(n.type).group === filter)
  const dayKey = (d: string) => new Date(d).toDateString()
  const todayKey = new Date().toDateString()
  const groups = [['Today', shown.filter(n => dayKey(n.created_at) === todayKey)], ['Earlier', shown.filter(n => dayKey(n.created_at) !== todayKey)]] as const
  const count = (g: 'money' | 'games') => notifications.filter(n => kindOf(n.type).group === g).length
  const PICKED = { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)', border: '1px solid transparent' } as const
  const PILL = { background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' } as const

  const panelContent = (
    <>
      <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-2.5">
        <span className="text-[18px] font-black" style={{ color: 'var(--text-primary)' }}>
          Notifications{freshIds.size > 0 && <span className="text-[13.5px] font-black ml-1.5" style={{ color: 'var(--label-blue)' }} data-testid="notif-new-count">{freshIds.size} new</span>}
        </span>
        <span className="flex items-center gap-3">
          {hasRead && (
            <button onClick={clearRead} className="text-[12.5px] font-extrabold" style={{ color: 'var(--text-muted)' }} data-testid="notif-clear">Clear read</button>
          )}
          {/* A plain way out (Back, a tap outside or the bell also close it). */}
          <button type="button" onClick={() => setOpen(false)} aria-label="Close notifications" data-testid="notif-close"
            className="inline-grid place-items-center rounded-full" style={{ width: 30, height: 30, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)', fontSize: 14, fontWeight: 800 }}>✕</button>
        </span>
      </div>
      {notifications.length > 0 && (
        <div className="flex gap-2 px-4 pb-3">
          {([['all', 'All', notifications.length], ['money', 'Money', count('money')], ['games', 'Games', count('games')]] as const).map(([k, t, n]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k} data-testid={`notif-filter-${k}`}
              className="rounded-full px-3.5 py-1.5 text-[12.5px] font-extrabold" style={filter === k ? PICKED : PILL}>
              {t}{k !== 'all' && <b className="ml-1" style={{ color: filter === k ? 'var(--today-block-fg)' : 'var(--label-blue)' }}>{n}</b>}
            </button>
          ))}
        </div>
      )}

      {notifications.length === 0 ? (
        <div className="px-6 pt-4 pb-8 text-center" data-testid="notif-empty">
          <div className="text-[28px]" aria-hidden>🎾</div>
          <div className="text-[15px] font-black mt-1" style={{ color: 'var(--text-primary)' }}>You&apos;re all caught up</div>
          <div className="text-[12.5px] mt-1" style={{ color: 'var(--text-muted)' }}>Payments, games and club news show up here.</div>
        </div>
      ) : (
        <div style={{ maxHeight: 420, overflowY: 'auto' }}>
          {groups.map(([label, rows]) => rows.length > 0 && (
            <div key={label}>
              <div className="px-4 pt-2.5 pb-1.5 text-[11.5px] font-black uppercase" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>{label}</div>
              {rows.map(n => {
                const k = kindOf(n.type), isNew = freshIds.has(n.id)
                return (
                  <div key={n.id} onClick={() => { markRead(n.id); closeToGo(); router.push(destinationFor(n.type)) }} data-testid="notif-row"
                    className="group flex items-start gap-3 px-4 py-3 cursor-pointer" style={{ borderTop: '1px solid var(--border)', opacity: label === 'Earlier' && !isNew ? 0.8 : 1 }}>
                    <span aria-hidden className="shrink-0 inline-flex items-center justify-center rounded-[12px] text-[15px] font-black" style={{ width: 38, height: 38, ...TONE[k.tone] }}>{k.mark}</span>
                    <div className="flex-1 min-w-0">
                      <div className={`text-[13.5px] leading-snug ${isNew ? 'font-extrabold' : 'font-semibold'}`} style={{ color: 'var(--text-primary)' }}>{n.message}</div>
                      <div className="text-[12px] mt-1" style={{ color: 'var(--text-muted)' }}>{timeAgo(n.created_at)}</div>
                    </div>
                    {isNew && <span className="w-2.5 h-2.5 rounded-full shrink-0 mt-1.5" style={{ background: '#3b82f6' }} data-testid="notif-dot" />}
                    <button onClick={e => { e.stopPropagation(); deleteNotification(n.id) }} aria-label="Delete notification"
                      className="shrink-0 w-6 h-6 rounded-full flex items-center justify-center opacity-60 hover:opacity-100" style={{ color: 'var(--text-muted)', background: 'var(--bg-raised)' }}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                    </button>
                  </div>
                )
              })}
            </div>
          ))}
          {shown.length === 0 && <div className="px-4 py-6 text-center text-[13px]" style={{ color: 'var(--text-muted)' }}>Nothing here.</div>}
        </div>
      )}
    </>
  )

  return (
    <div className="relative" ref={ref}>
      <button
        aria-label="Notifications"
        onClick={() => { if (!open) { setFreshIds(new Set(notifications.filter(n => !n.read).map(n => n.id))); setFilter('all') } setOpen(!open); if (!open && unread > 0) markAllRead() }}
        className="relative w-9 h-9 rounded-full flex items-center justify-center transition-all"
        style={{
          background: open ? 'var(--bg-raised)' : 'transparent',
          color: 'var(--text-muted)',
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
          <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
        </svg>
        {unread > 0 && (
          <div className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold"
            style={{ background: 'var(--brand-accent)', color: '#fff' }}>
            {unread > 9 ? '9+' : unread}
          </div>
        )}
      </button>

      {/* Phone: pinned under the top bar, full width with a small margin, so it never runs off the side of the screen. */}
      {open && panelPosition === 'top-right' && (
        <div ref={panelRef} data-testid="notif-panel" className="fixed left-3 right-3 top-[64px] md:absolute md:left-auto md:right-0 md:top-11 md:w-[380px] z-50 rounded-[20px] overflow-hidden"
          style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: '0 18px 40px rgba(0,0,0,.3)' }}>
          {panelContent}
        </div>
      )}

      {open && panelPosition === 'flyout' && flyoutCoords && createPortal(
        <div ref={panelRef} data-testid="notif-panel" className="fixed z-50 w-[380px] rounded-[20px] overflow-hidden"
          style={{ left: flyoutCoords.left, top: flyoutCoords.top, bottom: flyoutCoords.bottom, background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: '0 18px 40px rgba(0,0,0,.3)' }}>
          {panelContent}
        </div>,
        document.body,
      )}
    </div>
  )
}
