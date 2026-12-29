'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { CalendarButton } from '@/components/booking/GameButtons'
import SignupFields, { signupPayload, type SignupForm } from '@/components/tournaments/SignupFields'
import type { SignupView } from '@/lib/tournament-signup-server'
import { fmtClock } from '@/lib/clock'
import Glyph from '@/components/ui/Glyph'
import Sheet from '@/components/ui/Sheet'
import { ActionRow, ListHead, RowBox } from '@/components/ui/BoardBits'

export type SignupFacts = { id: string; name: string; date: string; start_time?: string | null; end_time?: string | null; format: string; formatName: string; points: number; rounds: number; club: string; address: string; courts: string }
const card: React.CSSProperties = { background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 20 }
const kicker = 'text-[11px] font-extrabold uppercase'
const OUTLINE: React.CSSProperties = { border: '1.5px solid var(--border)', color: 'var(--text-primary)' }
const addHours = (t: string, h: number) => { const [a, b] = t.split(':').map(Number); const m = Math.min(23 * 60 + 59, a * 60 + b + h * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }

export async function call(body: any): Promise<any> {
  const r = await fetch('/api/tournaments/entry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error ?? 'Something went wrong. Please try again.')
  return d
}

// Send the tournament to a friend: the share sheet where there is one, otherwise the link is copied. Always says what happened.
export async function shareTournament(id: string, name: string) {
  const url = `${window.location.origin}/tournaments/${id}`
  if (navigator.share) { try { await navigator.share({ title: name, text: `Join me at ${name}`, url }); return } catch (e) { if ((e as Error)?.name === 'AbortError') return } }
  try { await navigator.clipboard.writeText(url); toast.success('Link copied. Paste it to a friend') } catch { toast(`Send this link to a friend: ${url}`, { duration: 8000 }) }
}

// Everyone who's in so far, first names only.
export function WhoIn({ view }: { view: SignupView }) {
  const more = view.whoInCount - view.whoIn.length
  return (
    <div data-testid="who-in">
      <ListHead>Who&apos;s in</ListHead>
      <RowBox>
        {view.whoIn.length === 0 && <p className="px-4 py-3.5 text-[14px]" style={{ color: 'var(--text-muted)' }}>Be the first to join.</p>}
        {view.whoIn.map((p, i) => (
          <div key={i} className="flex items-center gap-3 px-3.5 py-2.5">
            <span aria-hidden className="shrink-0 grid place-items-center rounded-full text-white text-[12px] font-extrabold" style={{ width: 34, height: 34, background: 'linear-gradient(160deg,#3a73dc,#1d3f8d)' }}>{p.initials}</span>
            <span className="text-[15px] font-bold truncate" style={{ color: 'var(--text-primary)' }}>{p.name}</span>
          </div>
        ))}
        {more > 0 && <p className="px-4 py-3 text-[13.5px] font-bold" style={{ color: 'var(--text-muted)' }}>and {more} more</p>}
      </RowBox>
    </div>
  )
}

// The organiser calls it off: a row at the bottom of the page, then a pop-up that says what happens to everyone.
export function CancelTournament({ t, view }: { t: SignupFacts; view: SignupView }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [reason, setReason] = useState('')
  const go = async () => {
    setBusy(true)
    try { const d = await call({ tournamentId: t.id, action: 'cancel', reason }); toast.success(d.refunded ? `Cancelled. ${d.refunded} refunded.` : 'Cancelled'); setOpen(false); router.refresh() } catch (e: any) { toast.error(e.message) }
    setBusy(false)
  }
  return (
    <>
      <ActionRow icon="cross" red title="Cancel tournament" sub={view.price ? 'Everyone is told and paid back' : 'Everyone is told'} onClick={() => setOpen(true)} testId="cancel-tournament" />
      {open && (
        <Sheet label="Cancel tournament" title={`Cancel ${t.name}?`} onClose={() => setOpen(false)} cancelText="Keep it" busy={busy} action={view.price ? 'Cancel and refund everyone' : 'Cancel tournament'} onAction={go} testId="cancel-confirm">
          <p className="text-[14px] mt-3" style={{ color: 'var(--text-muted)' }}>{view.price ? `Everyone who paid is refunded in full${view.takenMoney ? ` (${view.takenMoney})` : ''} to their card, and` : 'Everyone'} gets a message.</p>
          <input value={reason} onChange={e => setReason(e.target.value.slice(0, 140))} placeholder="Reason (sent to players), e.g. Not enough players" className="input w-full mt-4" data-testid="cancel-reason" />
        </Sheet>
      )}
    </>
  )
}

function Tag({ children, tone }: { children: React.ReactNode; tone: 'green' | 'blue' | 'grey' }) {
  const bg = { green: '#22b06c', blue: 'var(--brand-primary)', grey: 'var(--bg-raised)' }[tone]
  return <span className="text-[10.5px] font-black rounded-full px-2 py-0.5" style={{ background: bg, color: tone === 'grey' ? 'var(--text-muted)' : '#fff', letterSpacing: '0.04em' }}>{children}</span>
}

// Players: join and pay, the waiting list, you're in. Club team: the entries, sign-up settings, message, cancel.
export default function SignupPanel({ t, view, me, initial }: { t: SignupFacts; view: SignupView; me: string; initial: SignupForm }) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [sure, setSure] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<SignupForm>(initial)
  const [msg, setMsg] = useState<string | null>(null)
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
          <div className={`grid gap-2 ${view.takenMoney ? 'grid-cols-2' : ''}`}>
            {[['WAITING', String(view.waitingCount)], ...(view.takenMoney ? [['TAKEN', view.takenMoney]] : [])].map(([k, v]) => (
              <div key={k} className="p-3" style={card}><div className={kicker} style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>{k}</div><div className="text-[20px] font-black" style={{ color: 'var(--text-primary)' }} data-testid={`entries-${k.toLowerCase()}`}>{v}</div></div>
            ))}
          </div>
        )}
        {s.signupOpen && (paid.length > 0 || waiting.length > 0) && (
          <div className="px-4 py-1 [&>*:last-child]:!border-0" style={card}>
            {paid.map(e => (
              <div key={e.id} className="flex items-center gap-2.5 py-2.5 text-[14px]" style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-primary)' }} data-testid="entry-row">
                <span className="flex-1 truncate">{e.name}</span><Tag tone="green">PAID{e.amount ? ` ${e.amount}` : ''}</Tag>
                {t && view.status === 'draft' && (sure === e.id
                  ? <button type="button" onClick={() => run('rm' + e.id, { action: 'remove', entryId: e.id }, d => toast.success(d.refunded ? 'Removed and refunded' : 'Removed'))} disabled={!!busy} className="text-[12px] font-extrabold" style={{ color: '#e5484d' }} data-testid="entry-remove-confirm">Remove{e.amount ? ' + refund' : ''}?</button>
                  : <button type="button" onClick={() => setSure(e.id)} className="text-[12px] font-bold" style={{ color: 'var(--text-muted)' }} data-testid="entry-remove">Remove</button>)}
              </div>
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
      </section>
    )
  }

  if (!s.signupOpen && !mine) return null

  // ---- You're in
  if (mine?.status === 'paid' || (joined && mine && mine.status !== 'waiting' && mine.status !== 'offered')) {
    return (
      <section className="flex flex-col gap-3" data-testid="signup-in">
        <div className="p-4" style={{ ...card, borderColor: 'color-mix(in srgb, var(--lime) 55%, var(--border))' }}>
          <div className="flex items-center gap-3">
            <span aria-hidden className="shrink-0 grid place-items-center rounded-full text-[22px]" style={{ width: 46, height: 46, background: 'var(--lime)', color: '#0b1220' }}>✓</span>
            <span><span className="block text-[20px] font-black leading-tight" style={{ color: 'var(--text-primary)' }}>You&apos;re in!</span>
              {view.price && mine?.id && <span className="block text-[13px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{view.price} paid · receipt emailed</span>}</span>
          </div>
          <div className={`grid gap-2 mt-3.5 ${t.start_time ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {t.start_time && <CalendarButton booking={{ id: t.id, date: t.date, start_time: t.start_time, end_time: t.end_time ?? addHours(t.start_time, 2) }} courtLabel={t.name} venueAddress={t.address} full />}
            <button type="button" onClick={() => shareTournament(t.id, t.name)} className="inline-flex items-center justify-center gap-1.5 rounded-full py-2.5 font-bold text-[14px]" style={OUTLINE} data-testid="signup-invite"><Glyph name="share" /> Invite a friend</button>
          </div>
        </div>
        {view.status === 'draft' && mine?.id && (sure === 'leave'
          ? <div className="p-3 flex flex-col gap-2" style={card}>
              <div className="text-[14px]" style={{ color: 'var(--text-primary)' }}>{mine.fullRefund && view.price ? `Leave and get your ${view.price} back?` : view.price ? 'Leave? The full-refund time has passed, so the entry fee is not refunded.' : 'Leave this tournament?'}</div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => run('leave', { action: 'leave' }, d => toast.success(d.refunded ? 'Left and refunded' : 'You left the tournament'))} disabled={!!busy} className="rounded-full py-2.5 font-extrabold text-[14px]" style={{ background: '#e5484d', color: '#fff' }} data-testid="signup-leave-confirm">Leave</button>
                <button type="button" onClick={() => setSure(null)} className="rounded-full py-2.5 font-bold text-[14px]" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }}>Stay in</button>
              </div>
            </div>
          : <button type="button" onClick={() => setSure('leave')} className="text-[13px] text-left px-1" style={{ minHeight: 40, color: 'var(--text-muted)' }} data-testid="signup-leave">Can&apos;t make it? {view.refundText}. <u>Leave</u></button>)}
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
            <Tag tone="blue">FULL{s.maxPlayers ? ` · ${view.taken} OF ${s.maxPlayers}` : ''}</Tag>
            <div className="text-[44px] font-black leading-none mt-3" style={{ color: 'var(--text-primary)' }} data-testid="signup-position">#{mine.position}</div>
            <div className="text-[17px] font-black" style={{ color: 'var(--text-primary)' }}>on the waiting list</div>
            <div className="text-[13px] mt-1" style={{ color: 'var(--text-muted)' }}>Nothing to pay now. If a spot opens we&apos;ll message you and hold it for 2 hours.</div>
          </div>
        )}
        <button type="button" onClick={() => run('leave', { action: 'leave' }, () => toast.success('Taken off the waiting list'))} disabled={!!busy} className="rounded-full py-2.5 font-bold text-[14px]" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }} data-testid="signup-leave-list">Leave the waiting list</button>
      </section>
    )
  }

  // ---- Join
  const full = view.left === 0
  const lime = 'w-full rounded-full py-3.5 font-extrabold text-[16.5px]', LIME: React.CSSProperties = { background: 'var(--lime)', color: '#0b1220' }
  const note = (text: string) => <div className="text-center text-[14.5px] font-bold p-3.5" style={{ ...card, color: 'var(--text-primary)' }}>{text}</div>
  return (
    <section data-testid="signup-details">
      {view.state !== 'open'
        ? note('Sign-ups have closed.')
        : mine?.status === 'paying'
          ? <button type="button" onClick={() => run('join', { action: 'join' })} disabled={!!busy} className={lime} style={LIME} data-testid="signup-join">Finish paying</button>
          : full
            ? (s.waitlist
              ? <button type="button" onClick={() => run('join', { action: 'join' }, d => toast.success(`You're #${d.waiting} on the waiting list`))} disabled={!!busy} className={lime} style={LIME} data-testid="signup-join">Join the waiting list</button>
              : note('This tournament is full.'))
            : <button type="button" onClick={() => run('join', { action: 'join' }, () => setJoined(true))} disabled={!!busy} className={lime} style={LIME} data-testid="signup-join">{busy === 'join' ? 'Opening…' : view.price ? `Join for ${view.price}` : 'Join'}</button>}
    </section>
  )
}
