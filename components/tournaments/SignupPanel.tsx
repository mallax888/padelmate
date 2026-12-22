'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { CalendarButton } from '@/components/booking/GameButtons'
import SignupFields, { signupPayload, type SignupForm } from '@/components/tournaments/SignupFields'
import type { SignupView } from '@/lib/tournament-signup-server'
import { fmtClock } from '@/lib/clock'

type T = { id: string; name: string; date: string; start_time?: string | null; end_time?: string | null; format: string; formatName: string; points: number; rounds: number; club: string; address: string; courts: string }
const card: React.CSSProperties = { background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 20 }
const kicker = 'text-[11px] font-extrabold uppercase'
const HERO = 'linear-gradient(160deg, #2457c5, #163a8a)'
const addHours = (t: string, h: number) => { const [a, b] = t.split(':').map(Number); const m = Math.min(23 * 60 + 59, a * 60 + b + h * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }

async function call(body: any): Promise<any> {
  const r = await fetch('/api/tournaments/entry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error ?? 'Something went wrong. Please try again.')
  return d
}

function Row({ k, v, testId }: { k: string; v: React.ReactNode; testId?: string }) {
  return <div className="flex justify-between gap-3 py-2.5 text-[14px]" style={{ borderBottom: '1px solid var(--border)' }} data-testid={testId}><span className="font-semibold" style={{ color: 'var(--text-primary)' }}>{k}</span><span className="text-right" style={{ color: 'var(--text-muted)' }}>{v}</span></div>
}
function Tag({ children, tone }: { children: React.ReactNode; tone: 'green' | 'orange' | 'blue' | 'grey' }) {
  const bg = { green: '#22b06c', orange: 'var(--amber-fill)', blue: 'var(--brand-primary)', grey: 'var(--bg-raised)' }[tone]
  return <span className="text-[10.5px] font-black rounded-full px-2 py-0.5" style={{ background: bg, color: tone === 'grey' ? 'var(--text-muted)' : tone === 'orange' ? '#0b1220' : '#fff', letterSpacing: '0.04em' }}>{children}</span>
}

// Players: join and pay, the waiting list, you're in. Club team: the entries, sign-up settings, message, cancel.
export default function SignupPanel({ t, view, me, initial }: { t: T; view: SignupView; me: string; initial: SignupForm }) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [sure, setSure] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<SignupForm>(initial)
  const [msg, setMsg] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [joined, setJoined] = useState(false)
  useEffect(() => { if (new URLSearchParams(window.location.search).get('joined') === '1') setJoined(true) }, [])

  const run = async (key: string, body: any, done?: (d: any) => void) => {
    setBusy(key)
    try {
      const d = await call({ tournamentId: t.id, ...body })
      if (d.url) { window.location.href = d.url; return }
      done?.(d); router.refresh()
    } catch (e: any) { toast.error(e.message) }
    setBusy(null)
  }
  const s = view.settings
  const mine = view.mine
  const startsHero = (
    <div className="rounded-[22px] p-4 text-white" style={{ background: HERO }}>
      <div className={kicker} style={{ letterSpacing: '0.1em', opacity: 0.75 }}>{view.startsText}</div>
      <div className="text-[21px] font-black mt-0.5">{t.name}</div>
      <div className="text-[13px] mt-0.5" style={{ opacity: 0.85 }}>{t.club}{t.courts ? ` · ${t.courts}` : ''}</div>
      <div className="flex flex-wrap gap-1.5 mt-2.5">
        {[t.formatName, t.points ? `${t.points} points` : '', t.rounds > 1 ? `${t.rounds} rounds` : '', s.membersOnly ? 'Members only' : ''].filter(Boolean).map(c => <span key={c} className="text-[12px] font-bold rounded-full px-2.5 py-1" style={{ background: '#ffffff22' }}>{c}</span>)}
      </div>
    </div>
  )

  // ---- Cancelled
  if (view.status === 'cancelled') return (
    <section className="p-4" style={card} data-testid="signup-cancelled">
      <div className="text-[17px] font-black" style={{ color: 'var(--text-primary)' }}>This tournament was cancelled</div>
      <p className="text-[13.5px] mt-1" style={{ color: 'var(--text-muted)' }}>{view.cancelledReason ? `${view.cancelledReason}. ` : ''}{view.price ? 'Everyone who paid has been refunded in full.' : ''}</p>
    </section>
  )

  // ---- The club team
  if (view.manage) {
    const entries = view.entries ?? []
    const paid = entries.filter(e => e.status === 'paid'), waiting = entries.filter(e => e.status !== 'paid')
    return (
      <section className="flex flex-col gap-3" data-testid="signup-entries">
        {s.signupOpen && (
          <div className="grid grid-cols-3 gap-2">
            {[['IN', `${view.taken}${s.maxPlayers ? `/${s.maxPlayers}` : ''}`], ['WAITING', String(view.waitingCount)], ['TAKEN', view.takenMoney ?? '$0']].map(([k, v]) => (
              <div key={k} className="p-3" style={card}><div className={kicker} style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>{k}</div><div className="text-[20px] font-black" style={{ color: 'var(--text-primary)' }} data-testid={`entries-${k.toLowerCase()}`}>{v}</div></div>
            ))}
          </div>
        )}
        {s.signupOpen && (paid.length > 0 || waiting.length > 0 || (view.desk ?? []).length > 0) && (
          <div className="px-4 py-1" style={card}>
            {paid.map(e => (
              <div key={e.id} className="flex items-center gap-2.5 py-2.5 text-[14px]" style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-primary)' }} data-testid="entry-row">
                <span className="flex-1 truncate">{e.name}</span><Tag tone="green">PAID{e.amount ? ` ${e.amount}` : ''}</Tag>
                {t && view.status === 'draft' && (sure === e.id
                  ? <button type="button" onClick={() => run('rm' + e.id, { action: 'remove', entryId: e.id }, d => toast.success(d.refunded ? 'Removed and refunded' : 'Removed'))} disabled={!!busy} className="text-[12px] font-extrabold" style={{ color: '#e5484d' }} data-testid="entry-remove-confirm">Remove{e.amount ? ' + refund' : ''}?</button>
                  : <button type="button" onClick={() => setSure(e.id)} className="text-[12px] font-bold" style={{ color: 'var(--text-muted)' }} data-testid="entry-remove">Remove</button>)}
              </div>
            ))}
            {(view.desk ?? []).map((n, i) => (
              <div key={`d${i}`} className="flex items-center gap-2.5 py-2.5 text-[14px]" style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-primary)' }}><span className="flex-1 truncate">{n}</span><Tag tone="grey">ADDED BY CLUB</Tag></div>
            ))}
            {waiting.map(e => (
              <div key={e.id} className="flex items-center gap-2.5 py-2.5 text-[14px]" style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-primary)' }} data-testid="entry-row">
                <span className="flex-1 truncate">{e.name}</span><Tag tone={e.status === 'offered' ? 'blue' : 'grey'}>{e.status === 'offered' ? 'SPOT HELD' : e.status === 'paying' ? 'PAYING' : 'WAITING'}</Tag>
                <button type="button" onClick={() => run('rm' + e.id, { action: 'remove', entryId: e.id })} disabled={!!busy} className="text-[12px] font-bold" style={{ color: 'var(--text-muted)' }}>Remove</button>
              </div>
            ))}
          </div>
        )}
        {editing ? (
          <div className="flex flex-col gap-2">
            <SignupFields value={form} onChange={setForm} />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => run('save', { action: 'settings', settings: signupPayload(form) }, () => { setEditing(false); toast.success('Sign-ups saved') })} disabled={!!busy} className="rounded-full py-2.5 font-extrabold text-[14px]" style={{ background: 'var(--brand-primary)', color: '#fff' }} data-testid="signup-save">{busy === 'save' ? 'Saving…' : 'Save sign-ups'}</button>
              <button type="button" onClick={() => setEditing(false)} className="rounded-full py-2.5 font-bold text-[14px]" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }}>Cancel</button>
            </div>
          </div>
        ) : view.status === 'draft' && (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => { setForm({ ...form, signupOpen: true }); setEditing(true) }} className="rounded-full py-2.5 font-bold text-[13.5px]" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }} data-testid="signup-edit">{s.signupOpen ? 'Edit sign-ups' : 'Open sign-ups'}</button>
            {s.signupOpen
              ? <button type="button" onClick={() => run('close', { action: 'settings', settings: { ...signupPayload(initial), signupOpen: false } }, () => toast.success('Sign-ups closed'))} disabled={!!busy} className="rounded-full py-2.5 font-bold text-[13.5px]" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }} data-testid="signup-close">Close sign-ups</button>
              : <span />}
          </div>
        )}
        {s.signupOpen && (msg === null
          ? <button type="button" onClick={() => setMsg('')} className="rounded-full py-2.5 font-bold text-[13.5px]" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }} data-testid="entries-message">Message everyone</button>
          : <div className="p-3 flex flex-col gap-2" style={card}>
              <textarea value={msg} onChange={e => setMsg(e.target.value.slice(0, 400))} rows={3} placeholder="e.g. Courts 1–3 tonight. Please arrive by 5:45 pm." className="rounded-xl p-3 text-[14px]" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} data-testid="entries-message-text" />
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => run('msg', { action: 'message', text: msg }, d => { setMsg(null); toast.success(`Sent to ${d.sent} ${d.sent === 1 ? 'player' : 'players'}`) })} disabled={!msg?.trim() || !!busy} className="rounded-full py-2.5 font-extrabold text-[14px] disabled:opacity-50" style={{ background: 'var(--brand-primary)', color: '#fff' }} data-testid="entries-message-send">Send</button>
                <button type="button" onClick={() => setMsg(null)} className="rounded-full py-2.5 font-bold text-[14px]" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }}>Cancel</button>
              </div>
            </div>)}
        {(view.status === 'draft' || view.status === 'in_progress') && (sure === 'cancel'
          ? <div className="p-4 flex flex-col gap-2" style={card} data-testid="cancel-confirm">
              <div className="text-[17px] font-black" style={{ color: 'var(--text-primary)' }}>Cancel {t.name}?</div>
              <p className="text-[13.5px]" style={{ color: 'var(--text-muted)' }}>{view.price ? `Everyone who paid is refunded in full (${view.takenMoney}) to their card, and` : 'Everyone'} gets a message.</p>
              <input value={reason} onChange={e => setReason(e.target.value.slice(0, 140))} placeholder="Reason (sent to players), e.g. Not enough players" className="rounded-xl px-3 py-2.5 text-[14px]" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} data-testid="cancel-reason" />
              <button type="button" onClick={() => run('cancel', { action: 'cancel', reason }, d => toast.success(d.refunded ? `Cancelled. ${d.refunded} refunded.` : 'Cancelled'))} disabled={!!busy} className="rounded-full py-3 font-extrabold text-[14px]" style={{ background: '#e5484d', color: '#fff' }} data-testid="cancel-go">{busy === 'cancel' ? 'Cancelling…' : view.price ? 'Cancel and refund everyone' : 'Cancel tournament'}</button>
              <button type="button" onClick={() => setSure(null)} className="rounded-full py-2.5 font-bold text-[14px]" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }}>Keep it</button>
            </div>
          : <button type="button" onClick={() => setSure('cancel')} className="text-[13px] font-bold self-center" style={{ color: '#e5484d' }} data-testid="cancel-tournament">Cancel tournament</button>)}
      </section>
    )
  }

  if (!s.signupOpen && !mine) return null

  // ---- You're in
  if (mine?.status === 'paid' || (joined && mine && mine.status !== 'waiting' && mine.status !== 'offered')) {
    const share = async () => {
      const url = `${window.location.origin}/tournaments/${t.id}`
      // Share sheet where there is one; otherwise copy the link. Always say what happened.
      if (navigator.share) { try { await navigator.share({ title: t.name, text: `Join me at ${t.name}`, url }); return } catch (e) { if ((e as Error)?.name === 'AbortError') return } }
      try { await navigator.clipboard.writeText(url); toast.success('Link copied. Paste it to a friend') } catch { toast(`Send this link to a friend: ${url}`, { duration: 8000 }) }
    }
    return (
      <section className="flex flex-col gap-3 text-center" data-testid="signup-in">
        <div className="mx-auto grid place-items-center rounded-full text-[28px]" style={{ width: 60, height: 60, background: 'var(--lime)', color: '#0b1220' }} aria-hidden>✓</div>
        <div className="text-[21px] font-black" style={{ color: 'var(--text-primary)' }}>You&apos;re in!</div>
        {view.price && <div className="text-[13px]" style={{ color: 'var(--text-muted)' }}>{view.price} paid · receipt emailed</div>}
        <div className="text-left">{startsHero}</div>
        <div className="grid grid-cols-2 gap-2">
          {t.start_time
            ? <CalendarButton booking={{ id: t.id, date: t.date, start_time: t.start_time, end_time: t.end_time ?? addHours(t.start_time, 2) }} courtLabel={t.name} venueAddress={t.address} full />
            : <span />}
          <button type="button" onClick={share} className="rounded-full py-2.5 font-bold text-[14px]" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }} data-testid="signup-invite">Invite a friend</button>
        </div>
        {view.status === 'draft' && mine?.id && (sure === 'leave'
          ? <div className="p-3 flex flex-col gap-2" style={card}>
              <div className="text-[14px]" style={{ color: 'var(--text-primary)' }}>{mine.fullRefund && view.price ? `Leave and get your ${view.price} back?` : view.price ? 'Leave? The full-refund time has passed, so the entry fee is not refunded.' : 'Leave this tournament?'}</div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => run('leave', { action: 'leave' }, d => toast.success(d.refunded ? 'Left and refunded' : 'You left the tournament'))} disabled={!!busy} className="rounded-full py-2.5 font-extrabold text-[14px]" style={{ background: '#e5484d', color: '#fff' }} data-testid="signup-leave-confirm">Leave</button>
                <button type="button" onClick={() => setSure(null)} className="rounded-full py-2.5 font-bold text-[14px]" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }}>Stay in</button>
              </div>
            </div>
          : <button type="button" onClick={() => setSure('leave')} className="text-[12.5px]" style={{ color: 'var(--text-muted)' }} data-testid="signup-leave">Can&apos;t make it? {view.refundText}. <u>Leave</u></button>)}
      </section>
    )
  }

  // ---- Waiting list / held spot
  if (mine?.status === 'waiting' || mine?.status === 'offered') {
    const until = mine.offeredUntil ? new Date(mine.offeredUntil).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : ''
    return (
      <section className="flex flex-col gap-3" data-testid="signup-waiting">
        {mine.status === 'offered' ? (
          <div className="p-4" style={{ ...card, border: '1.5px solid var(--lime)' }} data-testid="signup-offer">
            <div className={kicker} style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>A spot opened</div>
            <div className="text-[18px] font-black mt-0.5" style={{ color: 'var(--text-primary)' }}>Your spot is held until {fmtClock(until)}</div>
            <div className="text-[13px] mt-1" style={{ color: 'var(--text-muted)' }}>{view.price ? `Pay ${view.price} to take it, or it goes to the next person.` : 'Take it, or it goes to the next person.'}</div>
            <button type="button" onClick={() => run('take', { action: 'take' }, () => toast.success("You're in!"))} disabled={!!busy} className="w-full rounded-full py-3 mt-3 font-extrabold text-[15px]" style={{ background: 'var(--lime)', color: '#0b1220' }} data-testid="signup-take">{busy === 'take' ? 'Opening…' : `Take my spot${view.price ? ` · ${view.price}` : ''}`}</button>
          </div>
        ) : (
          <div className="p-5 text-center" style={card}>
            <Tag tone="orange">FULL{s.maxPlayers ? ` · ${view.taken} OF ${s.maxPlayers}` : ''}</Tag>
            <div className="text-[44px] font-black leading-none mt-3" style={{ color: 'var(--text-primary)' }} data-testid="signup-position">#{mine.position}</div>
            <div className="text-[17px] font-black" style={{ color: 'var(--text-primary)' }}>on the waiting list</div>
            <div className="text-[13px] mt-1" style={{ color: 'var(--text-muted)' }}>Nothing to pay now. If a spot opens we&apos;ll message you and hold it for 2 hours.</div>
          </div>
        )}
        <button type="button" onClick={() => run('leave', { action: 'leave' }, () => toast.success('Taken off the waiting list'))} disabled={!!busy} className="rounded-full py-2.5 font-bold text-[14px]" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }} data-testid="signup-leave-list">Leave the waiting list</button>
      </section>
    )
  }

  // ---- The details and Join
  const full = view.left === 0
  return (
    <section className="flex flex-col gap-3" data-testid="signup-details">
      {startsHero}
      <div className="p-4" style={card}>
        <div className={kicker} style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>Who&apos;s in · {view.whoInCount}{s.maxPlayers ? ` of ${s.maxPlayers}` : ''}</div>
        {view.whoIn.length > 0 ? (
          <>
            <div className="flex mt-2">{view.whoIn.map((p, i) => <span key={i} className="grid place-items-center rounded-full text-[10.5px] font-extrabold text-white" style={{ width: 30, height: 30, background: '#2457c5', border: '2px solid var(--bg-surface)', marginRight: -8 }}>{p.initials}</span>)}
              {view.whoInCount > view.whoIn.length && <span className="grid place-items-center rounded-full text-[10.5px] font-extrabold" style={{ width: 30, height: 30, background: 'var(--bg-raised)', color: 'var(--text-muted)', border: '2px solid var(--bg-surface)' }}>+{view.whoInCount - view.whoIn.length}</span>}</div>
            <div className="text-[13px] mt-2" style={{ color: 'var(--text-muted)' }}>{view.whoIn.slice(0, 3).map(p => p.name).join(', ')}{view.whoInCount > 3 ? ` and ${view.whoInCount - 3} others` : ''}</div>
          </>
        ) : <div className="text-[13px] mt-1.5" style={{ color: 'var(--text-muted)' }}>Be the first to join.</div>}
      </div>
      <div className="px-4 py-1" style={card}>
        <Row k="Entry" v={view.price ? `${view.price} each` : 'Free'} testId="signup-entry" />
        {s.prizes && <Row k="Prizes" v={`🏆 ${s.prizes}`} />}
        <Row k="Cancel" v={view.refundText} />
      </div>
      {view.state !== 'open'
        ? <div className="text-center text-[14px] font-bold p-3" style={card}>Sign-ups have closed.</div>
        : mine?.status === 'paying'
          ? <button type="button" onClick={() => run('join', { action: 'join' })} disabled={!!busy} className="rounded-full py-3.5 font-extrabold text-[16px]" style={{ background: 'var(--lime)', color: '#0b1220' }} data-testid="signup-join">Finish paying</button>
          : full
            ? (s.waitlist
              ? <button type="button" onClick={() => run('join', { action: 'join' }, d => toast.success(`You're #${d.waiting} on the waiting list`))} disabled={!!busy} className="rounded-full py-3.5 font-extrabold text-[15px]" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }} data-testid="signup-join">Join the waiting list</button>
              : <div className="text-center text-[14px] font-bold p-3" style={card}>This tournament is full.</div>)
            : <button type="button" onClick={() => run('join', { action: 'join' }, () => setJoined(true))} disabled={!!busy} className="rounded-full py-3.5 font-extrabold text-[16px]" style={{ background: 'var(--lime)', color: '#0b1220' }} data-testid="signup-join">{busy === 'join' ? 'Opening…' : view.price ? `Join for ${view.price}` : 'Join'}</button>}
      {view.left != null && view.state === 'open' && !full && <div className="text-center text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{view.left} {view.left === 1 ? 'spot' : 'spots'} left</div>}
    </section>
  )
}
