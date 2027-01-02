'use client'
// A game's chat (lib/chat-server.ts): the players' messages, game updates in grey, quick replies, and the buttons
// that only make sense in a chat about a booking: pay your share, find a 4th on Open play, and "Same time next week?".
import PullBar from '@/components/ui/PullBar'
import { whyNot } from '@/lib/why'
import Glyph from '@/components/ui/Glyph'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import Avatar from '@/components/ui/Avatar'
import BackLink from '@/components/ui/BackLink'
import { parentOf } from '@/lib/back'
import { StatusDot } from '@/components/ui/Icons'
import { CourtTile } from '@/components/booking/BookingTicket'
import { DirectionsButton, CalendarButton } from '@/components/booking/GameButtons'
import { QUICK_REPLIES, MAX_LENGTH, EDIT_MINUTES, updateText } from '@/lib/chat'
import type { ChatView, ChatMessage } from '@/lib/chat-server'

const POLL_MS = 4000
const tint = (id: string) => ['#1F5FB5', '#7c4dff', '#14a37f', '#5b6b8c', '#c2417a', '#2a8fbd'][parseInt(id.replace(/[^0-9a-f]/gi, '').slice(-2) || '0', 16) % 6]
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' }).replace(' ', ' ')
const dayKey = (iso: string) => new Date(iso).toDateString()
function dayHeading(iso: string): string {
  const d = new Date(iso), now = new Date()
  const y = new Date(now); y.setDate(now.getDate() - 1)
  if (d.toDateString() === now.toDateString()) return 'Today'
  if (d.toDateString() === y.toDateString()) return 'Yesterday'
  return d.toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' })
}

const CARD: React.CSSProperties = { background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 18 }

function MuteIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /><path d="M3 3l18 18" />
    </svg>
  )
}

// The title and the message box stay put while the messages scroll, lined up with them. On a wide screen the game sits beside the chat.
const RAIL = 'fixed z-30 left-0 right-0 md:left-[220px] px-3 sm:px-4 md:pl-[52px] md:pr-8'
const COLS = 'max-w-[640px] xl:max-w-[1100px] mx-auto xl:grid xl:grid-cols-[minmax(0,1fr)_380px] xl:gap-8 xl:items-start'
const PARTY = { host: ['none', 'Booked it'], paid: ['paid', 'Paid'], owes: ['owe', 'To pay'], playing: ['none', 'Playing'], link: ['none', 'Link sent'], open: ['none', 'Open play'], empty: ['none', 'Empty'] } as const

type Party = ChatView['party'][number]
const Face = ({ p, size }: { p: Party; size: number }) => p.id
  ? <Avatar name={p.name} photoUrl={p.photo} size={size} bg={tint(p.id)} />
  : <span aria-hidden className="grid place-items-center rounded-full font-black shrink-0" style={{ width: size, height: size, background: 'var(--bg-raised)', color: 'var(--text-muted)' }}>+</span>

// Who's playing and who has paid, under the game on a phone.
function Players({ view, hidden }: { view: ChatView; hidden: boolean }) {
  return (
    <div className={`${hidden ? 'hidden md:flex' : 'flex'} xl:hidden flex-wrap justify-center pb-3`} data-testid="chat-players">
      {view.party.map((p, i) => (
        <div key={p.id ?? i} className="w-1/4 px-0.5 min-w-0 flex flex-col items-center text-center" data-testid="chat-player">
          <Face p={p} size={38} />
          <b className="block w-full truncate text-[13px] mt-1" style={{ color: 'var(--text-primary)' }}>{p.id === view.me.id ? 'You' : p.name}</b>
          <StatusDot kind={PARTY[p.state][0]} text={PARTY[p.state][1]} />
        </div>
      ))}
    </div>
  )
}

// The same on a computer, beside the chat, with Directions and Calendar. The day, time and court are in the title.
function GamePanel({ view }: { view: ChatView }) {
  const { game, me, party } = view
  return (
    <div className="overflow-y-auto pl-8 pt-6 pb-6" style={{ height: '100vh', borderLeft: '1px solid var(--border)' }} data-testid="chat-game">
      {game.phase === 'before' && game.address && (
        <div className="grid grid-cols-2 gap-2 mb-4">
          <DirectionsButton address={game.address} full testId="chat-directions" />
          <CalendarButton booking={{ id: game.id, date: game.date, start_time: game.startTime, end_time: game.endTime }} courtLabel={game.court} venueAddress={game.address} full testId="chat-calendar" />
        </div>
      )}
      {party.map((p, i) => (
        <div key={p.id ?? i} className="flex items-center gap-3 py-2" data-testid="chat-party">
          <Face p={p} size={36} />
          <b className="flex-1 min-w-0 truncate text-[15px]" style={{ color: 'var(--text-primary)' }}>{p.id === me.id ? 'You' : p.name}</b>
          <StatusDot kind={PARTY[p.state][0]} text={PARTY[p.state][1]} />
        </div>
      ))}
    </div>
  )
}

export default function GameChat({ bookingId }: { bookingId: string }) {
  const [view, setView] = useState<ChatView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [openMsg, setOpenMsg] = useState<string | null>(null)
  const [navH, setNavH] = useState(0)
  const [topH, setTopH] = useState(0)
  const [headH, setHeadH] = useState(0)
  const head = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [fill, setFill] = useState(0)
  // While you type on a phone the players fold away, so the messages keep the room above the keyboard.
  const [typing, setTyping] = useState(false)
  const isTyping = useRef(false)
  // Edit and delete your own messages: the menu (press and hold, or tap), the message being edited, and the delete check.
  const [menuFor, setMenuFor] = useState<ChatMessage | null>(null)
  const [editing, setEditing] = useState<ChatMessage | null>(null)
  const [confirmDel, setConfirmDel] = useState<ChatMessage | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const lastCount = useRef(0)
  const draft = useRef('') // what you were typing when you started editing another message
  const nearBottom = useRef(true)

  const loaded = useRef(false)
  const load = useCallback(async () => {
    const res = await fetch(`/api/chat/${bookingId}`, { cache: 'no-store' }).catch(() => null)
    if (!res) return
    const d = await res.json().catch(() => ({}))
    // A hiccup while the chat is open keeps what's on the screen; only "not yours" or "gone" closes it.
    if (!res.ok) { if (!loaded.current || res.status === 403 || res.status === 404) setError(res.status === 401 ? 'Log in to open this chat.' : d.error ?? 'Could not open this chat.'); return }
    if (!loaded.current) window.dispatchEvent(new Event('padelmate:chat-read')) // it's read now: the count in the side menu drops
    loaded.current = true
    setError(null); setView(d.view)
  }, [bookingId])

  useEffect(() => {
    load()
    const t = setInterval(() => { if (document.visibilityState === 'visible') load() }, POLL_MS)
    const onFocus = () => load()
    window.addEventListener('focus', onFocus)
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus) }
  }, [load])

  // Sit the message box above the phone's bottom bar, and the game's title under its top bar.
  const open = !!view && !error
  useLayoutEffect(() => {
    const tall = (id: string) => (document.querySelector(`[data-testid=${id}]`) as HTMLElement | null)?.offsetHeight ?? 0
    const measure = () => { setNavH(tall('tab-bar')); setTopH(tall('top-bar')); if (!isTyping.current) setHeadH(head.current?.offsetHeight ?? 0) }
    measure(); window.addEventListener('resize', measure)
    const ro = new ResizeObserver(measure)
    if (head.current) ro.observe(head.current)
    return () => { ro.disconnect(); window.removeEventListener('resize', measure) }
  }, [open])
  // A short chat sits just above the message box, not at the top with a gap under it.
  useLayoutEffect(() => {
    const el = list.current; if (!el) return
    let below = 0
    for (let n = el.parentElement; n; n = n.parentElement) below += parseFloat(getComputedStyle(n).paddingBottom) || 0
    setFill(Math.ceil(el.getBoundingClientRect().top + window.scrollY + below))
  }, [view, headH, navH, topH])
  useEffect(() => {
    const onScroll = () => { nearBottom.current = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 160 }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  // Open at the newest message, and follow new ones while you're at the bottom.
  useLayoutEffect(() => {
    const n = view?.messages.length ?? 0
    if (n !== lastCount.current && (lastCount.current === 0 || nearBottom.current)) window.scrollTo(0, document.documentElement.scrollHeight)
    lastCount.current = n
  }, [view?.messages.length])
  // The title's height is only known once it's drawn: stay on the newest message when it settles.
  useLayoutEffect(() => { if (lastCount.current && nearBottom.current) window.scrollTo(0, document.documentElement.scrollHeight) }, [headH, navH])

  const act = async (key: string, url: string, method: string, body: object, done?: string) => {
    setBusy(key)
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    const d = await res?.json().catch(() => ({}))
    setBusy(null)
    if (!res?.ok) { toast.error(d?.error ?? 'Something went wrong. Please try again.'); return false }
    if (done) toast.success(done)
    await load()
    return true
  }

  const send = async (raw: string) => {
    const body = raw.trim()
    if (!body || sending) return
    setSending(true)
    const res = editing
      ? await fetch('/api/chat/message', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: editing.id, action: 'edit', text: body }) }).catch(() => null)
      : await fetch(`/api/chat/${bookingId}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: body }) }).catch(() => null)
    const d = await res?.json().catch(() => ({}))
    setSending(false)
    if (!res?.ok) { toast.error(d?.error ?? 'Could not send that. Try again.'); return }
    if (editing) { cancelEdit(); await load(); return }
    // Only clear what was sent: a quick reply leaves a half-typed message alone, and so does typing on while it sends.
    nearBottom.current = true
    if ((box.current?.value ?? '').trim() === body) { setText(''); if (box.current) box.current.style.height = '' }
    await load()
    box.current?.focus()
  }

  const payShare = async (share?: { splitId: string; courtName: string; date: string; time: string; invitedByName: string }) => {
    const s = share ?? view?.extras.myShare
    if (!s) return
    setBusy('pay')
    const res = await fetch('/api/pay-split', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ splitId: s.splitId, courtName: s.courtName, date: s.date, time: s.time, invitedByName: s.invitedByName }) }).catch(() => null)
    const d = await res?.json().catch(() => ({}))
    if (!res?.ok || !d?.url) { setBusy(null); toast.error(d?.error ?? 'Could not open payment. Try again.'); return }
    window.location.href = d.url
  }

  const startEdit = (m: ChatMessage) => {
    if (!editing) draft.current = text
    setMenuFor(null); setEditing(m); setText(m.body)
    requestAnimationFrame(() => { const t = box.current; if (!t) return; t.focus(); t.setSelectionRange(t.value.length, t.value.length); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 132) + 'px' })
  }
  const cancelEdit = () => { setEditing(null); setText(draft.current); draft.current = ''; if (box.current) box.current.style.height = '' }
  const copy = async (m: ChatMessage) => {
    setMenuFor(null)
    try { await navigator.clipboard.writeText(m.body); toast.success('Copied') } catch { toast.error('Could not copy that.') }
  }
  const remove = async (m: ChatMessage) => {
    setConfirmDel(null)
    const ok = await act('delete', '/api/chat/message', 'POST', { id: m.id, action: 'delete' })
    if (!ok) return
    toast(t => (
      <span className="flex items-center gap-4 text-[14px] font-bold" data-testid="chat-deleted-toast">
        Message deleted
        <button type="button" className="font-black" style={{ color: 'var(--brand-primary)' }} data-testid="chat-undo-delete"
          onClick={() => { toast.dismiss(t.id); act('undo', '/api/chat/message', 'POST', { id: m.id, action: 'undo-delete' }) }}>Undo</button>
      </span>
    ), { duration: 5000 })
  }

  if (error) {
    return (
      <div className="max-w-[640px] mx-auto">
        <div className="mb-4 hidden md:block"><BackLink fallback={parentOf(`/chat/${bookingId}`, '/mybookings')} /></div>
        <div className="p-6 text-center" style={CARD} data-testid="chat-error">
          <div className="text-[30px]" aria-hidden><Glyph name="chat" /></div>
          <p className="font-extrabold mt-2" style={{ color: 'var(--text-primary)' }}>{error}</p>
        </div>
      </div>
    )
  }
  if (!view) {
    return <div className="max-w-[640px] mx-auto"><div className="h-[60px] rounded-2xl animate-pulse" style={{ background: 'var(--bg-raised)' }} /></div>
  }

  const { game, me, people, messages, extras } = view
  const closed = extras.closed
  const others = people.filter(p => p.id !== me.id).map(p => p.name)
  const who = others.length > 1 ? `${others.slice(0, -1).join(', ')} and ${others[others.length - 1]}` : others[0] ?? ''
  const quiet = !closed && !messages.some(m => m.kind !== 'update') // nobody has written yet
  const numbered = /^court\s*\d+$/i.test(game.court.trim()) // otherwise the tile's one letter isn't enough to go by

  return (
    <div data-testid="game-chat">
      {/* Who and when, with mute: always in view, however long the chat gets. On a computer the game sits beside it. */}
      <div className={`${RAIL} pointer-events-none`} style={{ top: topH }}>
      <div className={COLS}>
      <div ref={head} className="pointer-events-auto -mx-3 px-3 sm:-mx-4 sm:px-4 md:mx-0 md:px-0 md:pt-3" style={{ background: 'var(--bg-base)', borderBottom: '1px solid var(--border)' }} data-testid="chat-head">
        <div className="flex items-center gap-3 py-3">
          <span className="hidden md:inline"><BackLink fallback={parentOf(`/chat/${bookingId}`, '/mybookings')} label="" className="grid place-items-center w-9 h-9 rounded-full text-[22px] leading-none" style={{ background: 'var(--bg-raised)', color: 'var(--text-primary)', padding: 0, margin: 0 }} /></span>
          <CourtTile name={game.court} size={50} />
          <div className="flex-1 min-w-0">
            <div role="heading" aria-level={1} className="text-[17px] min-[390px]:text-[18px] font-black leading-snug tracking-tight" style={{ color: 'var(--text-primary)' }} data-testid="chat-title">{game.when}<span className="sr-only">, {game.court}</span></div>
            <div className="text-[13.5px] truncate" style={{ color: 'var(--text-muted)' }} data-testid="chat-club">{numbered ? '' : `${game.court} · `}{game.club}</div>
          </div>
          {me.member && !closed && (
            <button type="button" className="min-h-[44px] inline-flex items-center justify-center gap-1.5 text-[13px] font-bold shrink-0" data-testid="chat-mute"
              aria-label={me.muted ? 'Turn alerts back on for this chat' : 'Mute alerts for this chat'} aria-pressed={me.muted}
              style={{ color: me.muted ? 'var(--text-primary)' : 'var(--text-muted)' }}
              disabled={busy === 'mute'} onClick={() => act('mute', `/api/chat/${bookingId}`, 'PATCH', { action: me.muted ? 'unmute' : 'mute' }, me.muted ? 'Alerts are back on for this game.' : "Muted. You won't get alerts for this game.")}>
              <MuteIcon />{me.muted ? 'Muted' : 'Mute'}
            </button>
          )}
        </div>
        <Players view={view} hidden={typing} />
      </div>

      <div className="hidden xl:block pointer-events-auto"><GamePanel view={view} /></div>
      </div>
      </div>

      <div className={COLS}>
      <div className="min-w-0" style={{ paddingTop: Math.max(0, headH - 24 + 12) }}>
      {/* What needs doing for this game, right where everyone's talking. */}
      <div className="flex flex-col gap-2 mb-3">
        {extras.myShare && (
          <div className="p-3.5 flex items-center gap-3" style={CARD} data-testid="chat-pay">
            <div className="flex-1 min-w-0">
              <div className="text-[14.5px] font-extrabold" style={{ color: 'var(--text-primary)' }}>Your share is {extras.myShare.amount}</div>
              <div className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>Pay now and everyone sees you're sorted.</div>
            </div>
            <button type="button" onClick={() => payShare()} disabled={busy === 'pay'} data-testid="chat-pay-button" className="rounded-full px-4 text-[14px] font-black shrink-0 disabled:opacity-60"
              style={{ minHeight: 44, background: 'var(--brand-primary)', color: '#fff' }}>{busy === 'pay' ? 'Opening…' : `Pay ${extras.myShare.amount}`}</button>
          </div>
        )}
        {extras.fourth.canAsk && (
          <div className="p-3.5 flex items-center gap-3" style={CARD} data-testid="chat-fourth">
            <div className="flex-1 min-w-0">
              <div className="text-[14.5px] font-extrabold" style={{ color: 'var(--text-primary)' }}>Need {extras.fourth.spotsLeft === 1 ? 'a 4th' : `${extras.fourth.spotsLeft} more`}?</div>
              <div className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>Put the empty {extras.fourth.spotsLeft === 1 ? 'spot' : 'spots'} on Open play and a player can join.</div>
            </div>
            <button type="button" className="btn-main btn-main-lime shrink-0" style={{ width: 'auto', minHeight: 44, borderRadius: 999, padding: '0 16px', fontSize: 14 }} data-testid="chat-fourth-button"
              disabled={busy === 'fourth'} onClick={() => act('fourth', `/api/chat/${bookingId}`, 'PATCH', { action: 'fourth' }, "It's on Open play. You'll see here when someone joins.")}>
              {busy === 'fourth' ? '…' : 'Find a player'}
            </button>
          </div>
        )}
        {!extras.fourth.canAsk && extras.fourth.onOpenPlay && extras.fourth.spotsLeft > 0 && game.phase === 'before' && (
          <Link href="/find-a-game" className="text-[12.5px] font-bold rounded-full px-3 py-1.5 self-start" style={{ background: 'rgba(59,130,246,.14)', color: 'var(--label-blue)' }} data-testid="chat-on-open-play">
            On Open play · {extras.fourth.spotsLeft} {extras.fourth.spotsLeft === 1 ? 'spot' : 'spots'} left ›
          </Link>
        )}
        {!me.member && (
          <div className="p-3.5 text-[13.5px]" style={{ ...CARD, color: 'var(--text-muted)' }} data-testid="chat-guest">
            <b style={{ color: 'var(--text-primary)' }}>You're not in this game yet.</b> Ask the players anything before you join.
          </div>
        )}
        {extras.rematch.canAsk && (
          <div className="p-3.5 flex items-center gap-3" style={CARD} data-testid="chat-rematch-ask">
            <div className="flex-1 min-w-0">
              <div className="text-[14.5px] font-extrabold" style={{ color: 'var(--text-primary)' }}>Good game? Play again?</div>
              <div className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>Ask the group about the same time next week.</div>
            </div>
            <button type="button" className="btn-main btn-main-lime shrink-0" style={{ width: 'auto', minHeight: 44, borderRadius: 999, padding: '0 16px', fontSize: 14 }} data-testid="chat-rematch-button"
              disabled={busy === 'rematch'} onClick={() => act('rematch', `/api/chat/${bookingId}`, 'PATCH', { action: 'rematch' })}>
              {busy === 'rematch' ? '…' : 'Ask the group'}
            </button>
          </div>
        )}
      </div>

      {/* The conversation. */}
      <div ref={list} className="flex flex-col justify-end gap-1.5" style={{ minHeight: fill ? `calc(100dvh - ${fill}px)` : undefined, paddingBottom: closed ? 12 : me.member ? 104 : 64 }} data-testid="chat-messages">
        {messages.map((m, i) => {
          const prev = messages[i - 1]
          const newDay = !prev || dayKey(prev.at) !== dayKey(m.at)
          const sameRun = !newDay && prev && prev.kind !== 'update' && prev.by?.id === m.by?.id && Date.parse(m.at) - Date.parse(prev.at) < 5 * 60000
          return (
            <div key={m.id}>
              {newDay && <div className="text-center text-[13px] font-extrabold my-3" style={{ color: 'var(--text-muted)' }}>{dayHeading(m.at)}</div>}
              <Message m={m} sameRun={!!sameRun} open={openMsg === m.id} onToggle={() => setOpenMsg(openMsg === m.id ? null : m.id)}
                onReport={() => act('report', '/api/chat/message', 'POST', { id: m.id, action: 'report' }, 'Thanks. The club has been told.').then(() => setOpenMsg(null))}
                onVote={(yes) => act('vote', '/api/chat/message', 'POST', { id: m.id, yes })} onPay={payShare} busy={busy} member={me.member}
                onMenu={() => setMenuFor(m)} beingEdited={editing?.id === m.id} />
            </div>
          )
        })}
        {(quiet || messages.length === 0) && (
          <p className="text-center text-[15px] font-bold py-5" style={{ color: 'var(--text-primary)' }} data-testid="chat-empty">{me.member && quiet && who ? `Say hi to ${who}` : 'No messages yet'}</p>
        )}
        <div ref={endRef} />
      </div>

      </div>
      </div>

      {/* Quick replies and the message box, kept above the phone's bottom bar. */}
      {closed ? (
        <p className="text-center text-[13px] py-4" style={{ color: 'var(--text-muted)' }} data-testid="chat-closed">{extras.cancelled ? 'This game was cancelled, so its chat is closed.' : 'This chat closed a week after the game.'}</p>
      ) : (
        // Fixed to the bottom of the screen (above the phone's bottom bar; beside the menu on a computer), so it's always
        // in reach however long the chat gets. The messages above leave room for it.
        <div className={`${RAIL} pointer-events-none`} style={{ bottom: navH }} data-testid="chat-composer">
          <div className={COLS}>
          <div className="pointer-events-auto min-w-0 pt-2 pb-3" style={{ background: 'linear-gradient(to top, var(--bg-base) 80%, transparent)' }}>
          {me.member && !editing && (
            <div className="flex gap-1.5 overflow-x-auto pb-2 -mx-1 px-1" style={{ scrollbarWidth: 'none' }} data-testid="chat-quick">
              {QUICK_REPLIES.map(q => (
                <button key={q} type="button" className="whitespace-nowrap rounded-full px-3.5 text-[13px] font-bold shrink-0" style={{ minHeight: 38, background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
                  disabled={sending} onClick={() => send(q)}>{q}</button>
              ))}
            </div>
          )}
          {editing && (
            <div className="flex items-center gap-2.5 rounded-[12px] pl-3 pr-1.5 py-1.5 mb-2" data-testid="chat-editing"
              style={{ background: 'var(--chat-quiet-bg, var(--brand-primary-muted))', borderLeft: '3px solid var(--brand-primary)' }}>
              <span className="min-w-0 flex-1">
                <span className="block text-[11.5px] font-black" style={{ color: 'var(--brand-primary-text)' }}>Editing</span>
                <span className="block text-[13px] truncate" style={{ color: 'var(--text-muted)' }}>{editing.body}</span>
              </span>
              <button type="button" onClick={cancelEdit} aria-label="Cancel editing" data-testid="chat-edit-cancel" className="grid place-items-center rounded-full shrink-0"
                style={{ width: 30, height: 30, background: 'var(--bg-raised)', color: 'var(--text-primary)' }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18"/></svg>
              </button>
            </div>
          )}
          <form className="flex items-end gap-2" onSubmit={e => { e.preventDefault(); send(text) }}>
            <textarea ref={box} rows={1} value={text} maxLength={MAX_LENGTH} data-testid="chat-input"
              placeholder={me.member ? 'Message the group…' : 'Ask the players a question…'} aria-label="Message"
              className="flex-1 resize-none rounded-[22px] px-4 py-[11px] text-[15px] leading-[22px] outline-none"
              style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)', maxHeight: 132 }}
              onFocus={() => { isTyping.current = true; setTyping(true) }} onBlur={() => { isTyping.current = false; setTyping(false) }}
              onChange={e => { setText(e.target.value); const t = e.target; t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 132) + 'px' }}
              onKeyDown={e => { if (e.key === 'Escape' && editing) { e.preventDefault(); cancelEdit() } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text) } }} />
            <button type="submit" aria-label={editing ? 'Save' : 'Send'} data-testid="chat-send" {...whyNot(!sending && !text.trim() && 'Type a message first')} disabled={sending}
              className="w-[46px] h-[46px] rounded-full flex items-center justify-center shrink-0 transition-colors"
              style={text.trim() ? { background: 'var(--lime)', color: '#14181d' } : { background: 'var(--bg-surface)', color: 'var(--text-muted)' }}>
              {editing
                ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5M5 12l7-7 7 7" /></svg>}
            </button>
          </form>
          </div>
          </div>
        </div>
      )}

      {/* Your message's menu: the chat dims, the message lifts, then Edit, Copy and Delete. */}
      {menuFor && (
        <div className="fixed inset-0 z-[80] flex flex-col justify-end md:justify-center items-center px-4 pb-8 md:pb-0" role="dialog" aria-modal="true" aria-label="Message options" data-testid="chat-menu">
          <button type="button" aria-label="Close" className="absolute inset-0" onClick={() => setMenuFor(null)}
            style={{ background: 'rgba(5,8,12,.6)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' }} />
          <div className="sheet-panel relative w-full max-w-[340px] flex flex-col items-end gap-2.5">
            <div className="text-[15px] leading-[1.35] px-3.5 py-2 whitespace-pre-wrap break-words max-w-[85%]"
              style={{ background: 'var(--brand-primary)', color: '#fff', borderRadius: '18px 18px 6px 18px', boxShadow: '0 14px 34px rgba(0,0,0,.45)', transform: 'scale(1.03)' }}>{menuFor.body}</div>
            <div className="w-[230px] rounded-[16px] overflow-hidden" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: '0 16px 40px rgba(0,0,0,.45)' }}>
              {menuFor.canChange && <MenuRow label="Edit" testId="chat-menu-edit" onClick={() => startEdit(menuFor)} icon={<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />} />}
              <MenuRow label="Copy" testId="chat-menu-copy" onClick={() => copy(menuFor)} icon={<><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></>} />
              {menuFor.canChange && <MenuRow label="Delete" danger testId="chat-menu-delete" onClick={() => { setConfirmDel(menuFor); setMenuFor(null) }} icon={<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />} />}
            </div>
            <p className="w-full text-center text-[12px] mt-1" style={{ color: '#c9d0db' }}>
              {menuFor.canChange ? `You can edit or delete for ${EDIT_MINUTES} minutes after sending` : `Messages can only be changed for ${EDIT_MINUTES} minutes after sending`}
            </p>
          </div>
        </div>
      )}

      {/* Delete asks once. */}
      {confirmDel && (
        <div className="fixed inset-0 z-[80] flex items-end md:items-center justify-center" role="dialog" aria-modal="true" aria-label="Delete this message?" data-testid="chat-delete-sheet">
          <button type="button" aria-label="Close" className="absolute inset-0" onClick={() => setConfirmDel(null)} style={{ background: 'rgba(5,8,12,.6)' }} />
          <div className="sheet-panel relative w-full md:max-w-[400px] rounded-t-[24px] md:rounded-[22px] p-5" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
            <PullBar className="md:hidden mb-4" onClose={() => setConfirmDel(null)} />
            <h2 className="page-title is-question" style={{ fontSize: 24 }}>Delete this message?</h2>
            <p className="text-[13.5px] mt-1 mb-4 leading-snug" style={{ color: 'var(--text-muted)' }}>&ldquo;{confirmDel.body.length > 80 ? confirmDel.body.slice(0, 80) + '…' : confirmDel.body}&rdquo; will be removed for everyone in this chat.</p>
            <button type="button" onClick={() => remove(confirmDel)} disabled={busy === 'delete'} data-testid="chat-delete-confirm"
              className="w-full rounded-full text-[15px] font-black" style={{ minHeight: 50, background: '#e5484d', color: '#fff' }}>Delete for everyone</button>
            <button type="button" onClick={() => setConfirmDel(null)} className="w-full rounded-full text-[15px] font-black mt-2.5"
              style={{ minHeight: 50, color: 'var(--text-primary)', border: '1.5px solid var(--border-strong, var(--border))' }}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}

function MenuRow({ label, icon, onClick, danger = false, testId }: { label: string; icon: React.ReactNode; onClick: () => void; danger?: boolean; testId: string }) {
  return (
    <button type="button" onClick={onClick} data-testid={testId} className="w-full flex items-center justify-between px-4 text-[15px] font-bold"
      style={{ minHeight: 48, color: danger ? '#e5484d' : 'var(--text-primary)', borderTop: '1px solid var(--border)' }}>
      {label}
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{icon}</svg>
    </button>
  )
}

type Share = { splitId: string; amount: string; courtName: string; date: string; time: string; invitedByName: string }
function Message({ m, sameRun, open, onToggle, onReport, onVote, onPay, busy, member, onMenu, beingEdited = false }: {
  m: ChatMessage; sameRun: boolean; open: boolean; onToggle: () => void; onReport: () => void; onVote: (yes: boolean) => void; onPay: (s: Share) => void; busy: string | null; member: boolean
  onMenu: () => void; beingEdited?: boolean
}) {
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null)
  if (m.kind === 'update') {
    return <div className="text-center text-[13px] my-1 px-4" style={{ color: 'var(--text-muted)' }} data-testid="chat-update">{updateText(m.body)}</div>
  }
  if (m.kind === 'rematch' && m.rematch) {
    const r = m.rematch
    return (
      <div className="my-2 p-4" style={{ ...CARD, borderColor: 'var(--brand-primary)' }} data-testid="chat-rematch">
        <div className="text-[12.5px] font-black" style={{ color: 'var(--label-blue)' }}>{m.mine ? 'You asked' : `${m.by?.name ?? 'Someone'} asked`}</div>
        <div className="text-[17px] font-black mt-0.5" style={{ color: 'var(--text-primary)' }}>Same time next week?</div>
        <div className="text-[13.5px]" style={{ color: 'var(--text-muted)' }}>{r.day}</div>
        <div className="text-[13px] mt-2" style={{ color: 'var(--text-primary)' }} data-testid="chat-rematch-tally">
          {r.yes.length > 0 && <span><Glyph name="thumb" /> {r.yes.join(', ')}</span>}{r.yes.length > 0 && r.no.length > 0 && <span style={{ color: 'var(--text-muted)' }}> · </span>}{r.no.length > 0 && <span style={{ color: 'var(--text-muted)' }}>Can't: {r.no.join(', ')}</span>}
        </div>
        {r.booked ? (
          <div className="mt-3" data-testid="chat-rematch-booked">
            <div className="text-[14px] font-extrabold" style={{ color: r.booked.cancelled ? 'var(--text-muted)' : 'var(--go-text)' }}>
              {r.booked.cancelled ? 'That booking was cancelled' : `Booked ✓ by ${r.booked.by}`}
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              {r.booked.share && (
                <button type="button" onClick={() => onPay(r.booked!.share!)} disabled={busy === 'pay'} data-testid="chat-rematch-pay"
                  className="rounded-full px-4 text-[14px] font-black disabled:opacity-60" style={{ minHeight: 44, background: 'var(--brand-primary)', color: '#fff' }}>
                  {busy === 'pay' ? 'Opening…' : `Pay my share · ${r.booked.share.amount}`}
                </button>
              )}
              {!r.booked.share && r.booked.paid && !r.booked.cancelled && <span className="text-[13px] font-bold" style={{ color: 'var(--text-muted)' }} data-testid="chat-rematch-paid">You're sorted ✓</span>}
              {!r.booked.cancelled && <Link href={`/chat/${r.booked.chatId}`} className="text-[13px] font-extrabold px-1" style={{ color: 'var(--label-blue)' }} data-testid="chat-rematch-next">Next week's chat ›</Link>}
            </div>
          </div>
        ) : r.allIn ? (
          <div className="mt-3">
            <div className="text-[14px] font-extrabold" style={{ color: 'var(--go-text)' }}>Everyone's in</div>
            {r.courtFree === false && <div className="text-[12.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>Every court looks taken then. You can pick another time.</div>}
            {r.bookHref && <Link href={r.bookHref} className="btn-main btn-main-lime mt-2" style={{ width: 'auto', display: 'inline-flex', minHeight: 44, borderRadius: 999, padding: '0 18px', fontSize: 14 }} data-testid="chat-rematch-book">Book it and split</Link>}
          </div>
        ) : member && (
          <div className="flex gap-2 mt-3">
            {[true, false].map(yes => {
              const on = r.myVote === yes
              return (
                <button key={String(yes)} type="button" disabled={busy === 'vote'} onClick={() => onVote(yes)} data-testid={yes ? 'chat-rematch-yes' : 'chat-rematch-no'}
                  className="rounded-full px-4 text-[14px] font-extrabold" style={{ minHeight: 42, background: on ? (yes ? 'var(--lime)' : 'var(--bg-raised)') : 'transparent', color: on && yes ? '#14181d' : 'var(--text-primary)', border: `1px solid ${on ? 'transparent' : 'var(--border)'}` }}>
                  {yes ? "I'm in" : "Can't make it"}
                </button>
              )
            })}
          </div>
        )}
      </div>
    )
  }
  const mine = m.mine
  return (
    <div className={`flex gap-2 ${mine ? 'justify-end' : 'justify-start'} ${sameRun ? '' : 'mt-1.5'}`} data-testid={mine ? 'chat-mine' : 'chat-theirs'}>
      {!mine && <div className="w-8 shrink-0 self-end">{!sameRun && m.by && <Avatar name={m.by.name} photoUrl={m.by.photo} size={32} bg={tint(m.by.id)} />}</div>}
      <div className={`max-w-[78%] flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
        {!mine && !sameRun && m.by && (
          <div className="text-[12px] font-extrabold mb-0.5 px-1" style={{ color: 'var(--label-blue)' }}>
            {m.by.name}{m.by.guest && <span className="font-semibold" style={{ color: 'var(--text-muted)' }}> · not in the game yet</span>}
          </div>
        )}
        {m.deleted ? (
          // A deleted message leaves a quiet marker so the chat still makes sense.
          <div className="text-[14px] px-3.5 py-2 italic" data-testid="chat-deleted"
            style={{ color: 'var(--text-muted)', border: '1.5px dashed var(--border-strong, var(--border))', borderRadius: mine ? '18px 18px 6px 18px' : '18px 18px 18px 6px' }}>Message deleted</div>
        ) : (
          // Your own message: tap, press and hold, or right-click for Edit, Copy and Delete. Someone else's: tap to report.
          <button type="button" data-testid={mine ? 'chat-mine-bubble' : undefined}
            onClick={mine ? onMenu : m.hidden ? undefined : onToggle}
            onContextMenu={mine ? (e => { e.preventDefault(); onMenu() }) : undefined}
            onPointerDown={mine ? (() => { hold.current = setTimeout(() => { hold.current = null; if (navigator.vibrate) navigator.vibrate(8) }, 450) }) : undefined}
            onPointerUp={() => { if (hold.current) { clearTimeout(hold.current); hold.current = null } }}
            onPointerLeave={() => { if (hold.current) { clearTimeout(hold.current); hold.current = null } }}
            className="text-left text-[15px] leading-[1.35] px-3.5 py-2 whitespace-pre-wrap break-words select-none md:select-text transition-opacity"
            style={mine
              ? { background: 'var(--brand-primary)', color: '#fff', borderRadius: '18px 18px 6px 18px', opacity: beingEdited ? 0.45 : 1, outline: beingEdited ? '2px solid var(--brand-primary)' : undefined, outlineOffset: 2, WebkitTouchCallout: 'none' }
              : { background: 'var(--bg-raised)', color: m.hidden ? 'var(--text-muted)' : 'var(--text-primary)', borderRadius: '18px 18px 18px 6px', fontStyle: m.hidden ? 'italic' : undefined }}>
            {m.body}
          </button>
        )}
        <div className="text-[11px] mt-0.5 px-1" style={{ color: 'var(--text-muted)' }}>
          {timeOf(m.at)}{m.edited && <span data-testid="chat-edited"> · edited</span>}{m.seen !== undefined && m.seen > 0 && <span data-testid="chat-seen"> · Seen by {m.seen}</span>}
        </div>
        {open && !mine && !m.hidden && !m.deleted && (
          <button type="button" onClick={onReport} disabled={busy === 'report'} className="text-[12.5px] font-extrabold rounded-full px-3 mt-1" data-testid="chat-report"
            style={{ minHeight: 34, background: 'var(--bg-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}>Report this message</button>
        )}
      </div>
    </div>
  )
}
