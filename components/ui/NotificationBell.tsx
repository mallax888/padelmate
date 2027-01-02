'use client'
import { destinationFor } from '@/lib/notify-links'
import { noticeOf } from '@/lib/notice'
import { clubSideFor, rememberViewMode } from '@/lib/view-mode'
import Glyph from '@/components/ui/Glyph'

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

export default function NotificationBell({ userId, role, panelPosition = 'top-right' }: { userId: string; role?: string | null; panelPosition?: 'top-right' | 'flyout' }) {
  const router = useRouter()
  const channelId = useId()
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [open, setOpen] = useState(false)
  // An alert about the club opens the club's side first: in Player view its money pages would send you Home.
  const go = (to: string) => {
    // Already on that page: show it fresh. Going there again would put it in the history twice, and Back would seem dead.
    if (new URL(to, window.location.origin).href === window.location.href) { router.refresh(); return }
    const side = clubSideFor(to, role)
    if (side) rememberViewMode(side)
    router.push(to); if (side) router.refresh()
  }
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

  // Short, beside the heading; read out in full.
  const timeAgo = (dateStr: string): [string, string] => {
    const mins = Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000), hours = Math.floor(mins / 60), days = Math.floor(hours / 24)
    const say = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'} ago`
    if (days > 0) return [`${days}d`, say(days, 'day')]
    if (hours > 0) return [`${hours}h`, say(hours, 'hour')]
    if (mins > 0) return [`${mins}m`, say(mins, 'minute')]
    return ['now', 'just now']
  }

  // Where a notification takes you (lib/notify-links.ts): the exact game or page it's about.

  const TONE = {
    paid: { background: 'rgba(34,176,108,.18)', color: '#22b06c' },
    todo: { background: 'rgba(245,158,11,.18)', color: 'var(--busy-amber)' },
    game: { background: 'rgba(59,130,246,.18)', color: 'var(--label-blue)' },
    news: { background: 'var(--bg-raised)', color: 'var(--text-muted)' },
  } as const
  const shown = notifications.filter(n => filter === 'all' || noticeOf(n.type, n.message).group === filter)
  const dayKey = (d: string) => new Date(d).toDateString()
  const todayKey = new Date().toDateString()
  const groups = [['Today', shown.filter(n => dayKey(n.created_at) === todayKey)], ['Earlier', shown.filter(n => dayKey(n.created_at) !== todayKey)]] as const
  const count = (g: 'money' | 'games') => notifications.filter(n => noticeOf(n.type, n.message).group === g).length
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
            className="inline-grid place-items-center rounded-full" style={{ width: 30, height: 30, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)', fontSize: 14, fontWeight: 800 }}><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden><path d="M18 6L6 18M6 6l12 12" /></svg></button>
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
          <div className="text-[28px]" aria-hidden><Glyph name="racket" /></div>
          <div className="text-[15px] font-black mt-1" style={{ color: 'var(--text-primary)' }}>You&apos;re all caught up</div>
          <div className="text-[12.5px] mt-1" style={{ color: 'var(--text-muted)' }}>Payments, games and club news show up here.</div>
        </div>
      ) : (
        <div style={{ maxHeight: 'min(560px, calc(100dvh - 250px))', overflowY: 'auto' }}>
          {groups.map(([label, rows]) => rows.length > 0 && (
            <div key={label}>
              <div className="px-4 pt-2.5 pb-1.5 text-[13px] font-black" style={{ color: 'var(--label-blue)' }}>{label}</div>
              {rows.map(n => {
                const k = noticeOf(n.type, n.message), isNew = freshIds.has(n.id), [ago, agoFull] = timeAgo(n.created_at)
                return (
                  <div key={n.id} onClick={() => { markRead(n.id); closeToGo(); go(destinationFor(n.type)) }} data-testid="notif-row"
                    className="flex items-center gap-3 pl-4 pr-2 py-[11px] cursor-pointer" style={{ borderTop: '1px solid var(--border)' }}>
                    <span aria-hidden className="shrink-0 inline-flex items-center justify-center rounded-[12px] text-[19px]" style={{ width: 40, height: 40, ...TONE[k.tone] }}><Glyph name={k.icon as any} /></span>
                    <div className="flex-1 min-w-0">
                      <div className={`text-[14px] leading-tight ${isNew ? 'font-black' : 'font-bold'}`} style={{ color: 'var(--text-primary)' }} data-testid="notif-title">{k.title}</div>
                      <div className="text-[12.5px] leading-snug mt-[3px] line-clamp-3" style={{ color: 'var(--text-muted)', overflowWrap: 'anywhere' }} data-testid="notif-detail">{k.detail}</div>
                    </div>
                    <div className="shrink-0 self-stretch flex flex-col items-end justify-between gap-1" style={{ minWidth: 34 }}>
                      <span className="flex items-center gap-1.5 text-[11.5px] font-semibold whitespace-nowrap pr-2" style={{ color: 'var(--text-muted)' }}>
                        <span aria-hidden>{ago}</span><span className="sr-only">{agoFull}</span>
                        {isNew && <span className="w-[9px] h-[9px] rounded-full" style={{ background: '#3b82f6' }} data-testid="notif-dot" />}
                      </span>
                      <button onClick={e => { e.stopPropagation(); deleteNotification(n.id) }} aria-label={`Delete: ${k.title}`} data-testid="notif-delete"
                        className="inline-grid place-items-center rounded-full -mb-1.5" style={{ width: 30, height: 30, color: 'var(--text-muted)' }}>
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden><path d="M18 6L6 18M6 6l12 12" /></svg>
                      </button>
                    </div>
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
          <div className="bell-count absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold"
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
