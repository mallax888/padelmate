'use client'
// A game's chat (lib/chat-server.ts): the players' messages, game updates in grey, quick replies, and the buttons
// that only make sense in a chat about a booking: pay your share, find a 4th on Open play, and "Same time next week?".
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import Avatar from '@/components/ui/Avatar'
import BackLink from '@/components/ui/BackLink'
import { QUICK_REPLIES, MAX_LENGTH } from '@/lib/chat'
import type { ChatView, ChatMessage } from '@/lib/chat-server'

const POLL_MS = 4000
const tint = (id: string) => ['#1F5FB5', '#7c4dff', '#14a37f', '#e07a2f', '#c2417a', '#2a8fbd'][parseInt(id.replace(/[^0-9a-f]/gi, '').slice(-2) || '0', 16) % 6]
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

function BellIcon({ off }: { off: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      {off && <path d="M3 3l18 18" />}
    </svg>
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
  const endRef = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const lastCount = useRef(0)
  const nearBottom = useRef(true)

  const load = useCallback(async () => {
    const res = await fetch(`/api/chat/${bookingId}`, { cache: 'no-store' }).catch(() => null)
    if (!res) return
    const d = await res.json().catch(() => ({}))
    if (!res.ok) { setError(d.error ?? 'Could not open this chat.'); return }
    setError(null); setView(d.view)
  }, [bookingId])

  useEffect(() => {
    load()
    const t = setInterval(() => { if (document.visibilityState === 'visible') load() }, POLL_MS)
    const onFocus = () => load()
    window.addEventListener('focus', onFocus)
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus) }
  }, [load])

  // Sit the message box above the phone's bottom bar.
  useEffect(() => {
    const measure = () => setNavH((document.querySelector('[data-testid=tab-bar]') as HTMLElement | null)?.offsetHeight ?? 0)
    measure(); window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])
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
    const res = await fetch(`/api/chat/${bookingId}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: body }) }).catch(() => null)
    const d = await res?.json().catch(() => ({}))
    setSending(false)
    if (!res?.ok) { toast.error(d?.error ?? 'Could not send that. Try again.'); return }
    setText(''); nearBottom.current = true
    if (box.current) box.current.style.height = ''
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

  if (error) {
    return (
      <div className="max-w-[640px] mx-auto">
        <div className="mb-4"><BackLink fallback="/mybookings" /></div>
        <div className="p-6 text-center" style={CARD} data-testid="chat-error">
          <div className="text-[30px]" aria-hidden>💬</div>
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
  const names = people.map(p => (p.id === me.id ? 'You' : p.name))

  return (
    <div className="max-w-[640px] mx-auto" data-testid="game-chat">
      {/* Who and when, with mute. */}
      <div className="flex items-center gap-3 mb-3">
        <span className="hidden md:inline"><BackLink fallback="/mybookings" label="" className="text-[22px] leading-none px-1" /></span>
        <div className="flex shrink-0" aria-hidden>
          {people.slice(0, 4).map((p, i) => (
            <span key={p.id} style={{ marginLeft: i ? -10 : 0, borderRadius: 999, boxShadow: '0 0 0 2px var(--bg-base)' }}><Avatar name={p.name} photoUrl={p.photo} size={34} bg={tint(p.id)} /></span>
          ))}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[16px] font-black truncate" style={{ color: 'var(--text-primary)' }} data-testid="chat-title">{game.title}</div>
          <div className="text-[12.5px] truncate" style={{ color: 'var(--text-muted)' }}>{game.club} · {names.join(', ')}</div>
        </div>
        {me.member && !closed && (
          <button type="button" className="h-10 rounded-full px-3 inline-flex items-center gap-1.5 text-[13px] font-extrabold shrink-0" data-testid="chat-mute"
            aria-label={me.muted ? 'Turn alerts back on for this chat' : 'Mute alerts for this chat'} aria-pressed={me.muted}
            style={{ background: me.muted ? 'var(--bg-raised)' : 'transparent', color: me.muted ? 'var(--text-muted)' : 'var(--text-primary)', border: '1px solid var(--border)' }}
            disabled={busy === 'mute'} onClick={() => act('mute', `/api/chat/${bookingId}`, 'PATCH', { action: me.muted ? 'unmute' : 'mute' }, me.muted ? 'Alerts are back on for this game.' : "Muted. You won't get alerts for this game.")}>
            <BellIcon off={me.muted} />{me.muted ? 'Muted' : 'Mute'}
          </button>
        )}
      </div>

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
        {extras.unpaid.length > 0 && (
          <div className="text-[12.5px] font-bold rounded-full px-3 py-1.5 self-start" style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }} data-testid="chat-unpaid">
            Still to pay: {extras.unpaid.join(', ')}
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
      <div className="flex flex-col gap-1.5" style={{ paddingBottom: closed ? 12 : me.member ? 132 : 88 }} data-testid="chat-messages">
        {messages.length === 0 && (
          <div className="text-center py-10" data-testid="chat-empty">
            <div className="text-[34px]" aria-hidden>👋</div>
            <p className="font-extrabold mt-1" style={{ color: 'var(--text-primary)' }}>No messages yet</p>
            <p className="text-[13.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{closed ? 'This chat has closed.' : 'Say hi, or tap a quick reply below.'}</p>
          </div>
        )}
        {messages.map((m, i) => {
          const prev = messages[i - 1]
          const newDay = !prev || dayKey(prev.at) !== dayKey(m.at)
          const sameRun = !newDay && prev && prev.kind !== 'update' && prev.by?.id === m.by?.id && Date.parse(m.at) - Date.parse(prev.at) < 5 * 60000
          return (
            <div key={m.id}>
              {newDay && <div className="text-center text-[11.5px] font-extrabold uppercase my-3" style={{ letterSpacing: '0.08em', color: 'var(--text-muted)' }}>{dayHeading(m.at)}</div>}
              <Message m={m} sameRun={!!sameRun} open={openMsg === m.id} onToggle={() => setOpenMsg(openMsg === m.id ? null : m.id)}
                onReport={() => act('report', '/api/chat/message', 'POST', { id: m.id, action: 'report' }, 'Thanks. The club has been told.').then(() => setOpenMsg(null))}
                onVote={(yes) => act('vote', '/api/chat/message', 'POST', { id: m.id, yes })} onPay={payShare} busy={busy} member={me.member} />
            </div>
          )
        })}
        <div ref={endRef} />
      </div>

      {/* Quick replies and the message box, kept above the phone's bottom bar. */}
      {closed ? (
        <p className="text-center text-[13px] py-4" style={{ color: 'var(--text-muted)' }} data-testid="chat-closed">This chat closed a week after the game.</p>
      ) : (
        // Fixed to the bottom of the screen (above the phone's bottom bar; beside the menu on a computer), so it's always
        // in reach however long the chat gets. The messages above leave room for it.
        <div className="fixed z-30 left-0 right-0 md:left-[220px] px-3 sm:px-4 md:px-8 pt-2 pb-3" style={{ bottom: navH, background: 'linear-gradient(to top, var(--bg-base) 80%, transparent)' }} data-testid="chat-composer">
          <div className="max-w-[640px] mx-auto">
          {me.member && (
            <div className="flex gap-1.5 overflow-x-auto pb-2 -mx-1 px-1" style={{ scrollbarWidth: 'none' }} data-testid="chat-quick">
              {QUICK_REPLIES.map(q => (
                <button key={q} type="button" className="whitespace-nowrap rounded-full px-3.5 text-[13px] font-bold shrink-0" style={{ minHeight: 36, background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
                  disabled={sending} onClick={() => send(q)}>{q}</button>
              ))}
            </div>
          )}
          <form className="flex items-end gap-2" onSubmit={e => { e.preventDefault(); send(text) }}>
            <textarea ref={box} rows={1} value={text} maxLength={MAX_LENGTH} data-testid="chat-input"
              placeholder={me.member ? 'Message the group…' : 'Ask the players a question…'} aria-label="Message"
              className="flex-1 resize-none rounded-[22px] px-4 py-[11px] text-[15px] leading-[22px] outline-none"
              style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)', maxHeight: 132 }}
              onChange={e => { setText(e.target.value); const t = e.target; t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 132) + 'px' }}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text) } }} />
            <button type="submit" aria-label="Send" data-testid="chat-send" disabled={!text.trim() || sending}
              className="w-[46px] h-[46px] rounded-full flex items-center justify-center shrink-0 transition-colors"
              style={text.trim() ? { background: 'var(--lime)', color: '#14181d' } : { background: 'var(--bg-raised)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5M5 12l7-7 7 7" /></svg>
            </button>
          </form>
          </div>
        </div>
      )}
    </div>
  )
}

type Share = { splitId: string; amount: string; courtName: string; date: string; time: string; invitedByName: string }
function Message({ m, sameRun, open, onToggle, onReport, onVote, onPay, busy, member }: {
  m: ChatMessage; sameRun: boolean; open: boolean; onToggle: () => void; onReport: () => void; onVote: (yes: boolean) => void; onPay: (s: Share) => void; busy: string | null; member: boolean
}) {
  if (m.kind === 'update') {
    return <div className="flex justify-center my-1"><span className="text-[12px] font-semibold rounded-full px-3 py-1 text-center" style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }} data-testid="chat-update">{m.body}</span></div>
  }
  if (m.kind === 'rematch' && m.rematch) {
    const r = m.rematch
    return (
      <div className="my-2 p-4" style={{ ...CARD, borderColor: 'var(--brand-primary)' }} data-testid="chat-rematch">
        <div className="text-[11px] font-black uppercase" style={{ letterSpacing: '0.1em', color: 'var(--label-blue)' }}>{m.mine ? 'You asked' : `${m.by?.name ?? 'Someone'} asked`}</div>
        <div className="text-[17px] font-black mt-0.5" style={{ color: 'var(--text-primary)' }}>Same time next week?</div>
        <div className="text-[13.5px]" style={{ color: 'var(--text-muted)' }}>{r.day}</div>
        <div className="text-[13px] mt-2" style={{ color: 'var(--text-primary)' }} data-testid="chat-rematch-tally">
          {r.yes.length > 0 && <span>👍 {r.yes.join(', ')}</span>}{r.yes.length > 0 && r.no.length > 0 && <span style={{ color: 'var(--text-muted)' }}> · </span>}{r.no.length > 0 && <span style={{ color: 'var(--text-muted)' }}>Can't: {r.no.join(', ')}</span>}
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
            <div className="text-[14px] font-extrabold" style={{ color: 'var(--go-text)' }}>Everyone's in 🎉</div>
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
        <button type="button" onClick={mine || m.hidden ? undefined : onToggle} className="text-left text-[15px] leading-[1.35] px-3.5 py-2 whitespace-pre-wrap break-words"
          style={mine
            ? { background: 'var(--brand-primary)', color: '#fff', borderRadius: '18px 18px 6px 18px', cursor: 'default' }
            : { background: 'var(--bg-surface)', color: m.hidden ? 'var(--text-muted)' : 'var(--text-primary)', border: '1px solid var(--border)', borderRadius: '18px 18px 18px 6px', fontStyle: m.hidden ? 'italic' : undefined }}>
          {m.body}
        </button>
        <div className="text-[11px] mt-0.5 px-1" style={{ color: 'var(--text-muted)' }}>
          {timeOf(m.at)}{m.seen !== undefined && m.seen > 0 && <span data-testid="chat-seen"> · Seen by {m.seen}</span>}
        </div>
        {open && !mine && !m.hidden && (
          <button type="button" onClick={onReport} disabled={busy === 'report'} className="text-[12.5px] font-extrabold rounded-full px-3 mt-1" data-testid="chat-report"
            style={{ minHeight: 34, background: 'var(--bg-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}>Report this message</button>
        )}
      </div>
    </div>
  )
}
