'use client'

import toast from 'react-hot-toast'
import { fmtClock } from '@/lib/clock'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import OfferSheet from '@/components/admin/OfferSheet'
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import { formatDate } from '@/lib/utils'
import { reminderButton, reminderCounts, type FillGap, type OverdueLine } from '@/lib/today-actions'
import MoneyBubble from '@/components/ui/MoneyBubble'
import { BellIcon, CalendarIcon, StatusDot } from '@/components/ui/Icons'

// The two jobs an owner can do from Needs attention on Today, each right where it is listed: send a reminder to
// everyone who owes, and offer a discount to fill the biggest gap. Each opens a sheet over Today, does the job,
// and then the row says what was done.

function Shell({ tone, mark, title, text, children, done, testid, bubble }: { tone: 'red' | 'blue'; mark: string; title: string; text: string; children?: React.ReactNode; done?: boolean; testid: string; bubble?: React.ReactNode }) {
  const color = done ? 'var(--brand-primary-text)' : tone === 'red' ? 'var(--brand-crimson)' : 'var(--brand-primary-text)'
  const bg = done ? 'var(--brand-primary-muted)' : tone === 'red' ? 'var(--brand-crimson-muted)' : 'var(--brand-primary-muted)'
  return (
    <div className="flex items-center gap-3 px-3.5 py-3" style={{ minHeight: 60, borderBottom: '1px solid var(--border)' }} data-testid={testid} data-done={done ? 'true' : 'false'}>
      <span aria-hidden className="inline-flex items-center justify-center rounded-[11px] font-extrabold shrink-0" style={{ width: 34, height: 34, background: bg, color }}>{done ? '✓' : mark}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-bold" style={{ color: 'var(--text-primary)' }}>{title}</span>
        <span className="block text-[11.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{text}</span>
      </span>
      {bubble}
      {children}
    </div>
  )
}
const Action = ({ children, onClick, testid, hero }: { children: React.ReactNode; onClick: () => void; testid: string; hero?: boolean }) => (
  <button type="button" onClick={onClick} data-testid={testid} className={hero ? 'shrink-0 rounded-[12px] px-4 text-[13px] font-extrabold' : 'shrink-0 rounded-[10px] px-3.5 text-[12.5px] font-extrabold'}
    style={hero ? { minHeight: 42, background: '#d4f53c', color: '#17240a' } : { minHeight: 38, background: '#d4f53c', color: '#17240a' }}>{children}</button>
)

function Dialog({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4" style={{ background: 'rgba(5,10,18,0.6)' }} role="dialog" aria-modal="true" aria-label={label} onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto sheet-panel rounded-t-[22px] sm:rounded-[22px] p-5" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>{children}</div>
    </div>
  )
}

export function OverdueRow({ currency, lines, total, notDueCount, notDueTotal, autoOpen }: {
  currency: CurrencyCode; lines: OverdueLine[]; total: number; notDueCount: number; notDueTotal: number; autoOpen: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(autoOpen)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<{ told: number } | null>(null)
  // Reminders sent one at a time from the pop-up: 'busy' while sending, 'sent' once done. A share that has been reminded is
  // left out of "Remind everyone left", so nobody is nudged twice by accident.
  const [one, setOne] = useState<Record<string, 'busy' | 'sent'>>({})
  const [told, setTold] = useState(0)
  useEffect(() => { if (autoOpen) setOpen(true) }, [autoOpen])
  const left = lines.filter(l => one[l.id] !== 'sent')
  const counts = reminderCounts(left)
  const money = (n: number) => formatPrice(n, currency)
  const someSent = left.length < lines.length

  async function post(id: string, say = false): Promise<number | null> {
    try {
      const res = await fetch('/api/admin/remind-shares', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
      if (!res.ok) return null
      const d = await res.json().catch(() => ({ told: 0 }))
      // One at a time: say who was told (the friend, and the booker's copy).
      if (say && d.summary) toast.success(d.summary, { duration: 6000 })
      return d.told ?? 0
    } catch { return null }
  }

  async function remindOne(id: string) {
    setError(null); setOne(o => ({ ...o, [id]: 'busy' }))
    const n = await post(id, true)
    if (n === null) { setOne(o => { const c = { ...o }; delete c[id]; return c }); setError('We could not send that reminder. Please try again in a moment.'); return }
    setOne(o => ({ ...o, [id]: 'sent' })); setTold(t => t + n)
    // That was the last one: same ending as "Remind all".
    if (lines.every(l => l.id === id || one[l.id] === 'sent')) { setSent({ told: told + n }); setOpen(false); router.refresh() }
  }

  async function remindAll() {
    setBusy(true); setError(null)
    let n = told, failed = 0
    for (const l of left) {
      const r = await post(l.id)
      if (r === null) failed++
      else { n += r; setOne(o => ({ ...o, [l.id]: 'sent' })) }
    }
    setBusy(false)
    if (failed > 0 && failed === left.length && !someSent) { setError('We could not send the reminders. Please try again in a moment.'); return }
    if (failed > 0) setError(`${failed} of ${left.length} could not be sent.`)
    setTold(n); setSent({ told: n }); if (failed === 0) setOpen(false)
    router.refresh()
  }

  const title = `${lines.length} ${lines.length === 1 ? 'share' : 'shares'} overdue`
  const more = notDueCount > 0 ? `${notDueCount} more (${money(notDueTotal)}) ${notDueCount === 1 ? 'is' : 'are'} not due yet. Those remind themselves.` : 'Friends past the time they had to pay their part.'
  const allCounts = reminderCounts(lines)
  return (
    <>
      {sent
        ? <Shell tone="red" mark="$" done testid="overdue-row" title="Reminders sent" text={`${allCounts.friends} ${allCounts.friends === 1 ? 'friend' : 'friends'} and ${allCounts.organisers === 1 ? 'the organiser' : 'the organisers'} have been told, just now.`} />
        : <Shell tone="red" mark="$" testid="overdue-row" title={title} text={more} bubble={<MoneyBubble kind="loss" size={14} testId="overdue-amount">{money(total)}</MoneyBubble>}><Action testid="remind-all" onClick={() => setOpen(true)}>Remind all</Action></Shell>}
      {open && (
        <Dialog label="Remind overdue shares" onClose={() => { if (!busy) setOpen(false) }}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-xl font-extrabold" style={{ color: 'var(--text-primary)' }}>Remind about {lines.length} overdue {lines.length === 1 ? 'share' : 'shares'}</h3>
              <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>Each friend gets a nudge, and so does the person who booked. Remind one share at a time, or everyone left.</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} disabled={busy} aria-label="Close" className="text-xl leading-none px-2" style={{ color: 'var(--text-muted)' }}>×</button>
          </div>
          <div className="mt-4 rounded-xl overflow-hidden" style={{ border: '1px solid var(--border)' }} data-testid="remind-list">
            {lines.map(l => (
              <div key={l.id} className="flex items-center justify-between gap-3 px-3 py-2.5" style={{ borderBottom: '1px solid var(--border)' }} data-testid="remind-line">
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-bold truncate" style={{ color: 'var(--text-primary)' }}>{l.playerName}</div>
                  <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{l.courtName} · {formatDate(l.date)} {fmtClock(String(l.startTime))}{l.organiserName ? ` · booked by ${l.organiserName}` : ''}</div>
                </div>
                <MoneyBubble kind="loss" size={12} testId="overdue-line-amount">{money(l.amount)}</MoneyBubble>
                {one[l.id] === 'sent'
                  ? <span data-testid="remind-done" className="shrink-0 rounded-[10px] px-3 text-[12px] font-extrabold inline-flex items-center" style={{ minHeight: 36, background: 'var(--brand-green-muted)', color: 'var(--brand-green)', border: '1px solid var(--brand-green)' }}>✓ Reminded</span>
                  : <button type="button" onClick={() => void remindOne(l.id)} disabled={busy || one[l.id] === 'busy'} data-testid="remind-one" aria-label={`Remind about ${l.playerName}, ${money(l.amount)}`}
                      className="shrink-0 rounded-[10px] px-3 text-[12px] font-extrabold disabled:opacity-60" style={{ minHeight: 36, background: 'var(--bg-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}>
                      {one[l.id] === 'busy' ? 'Sending…' : 'Remind'}
                    </button>}
              </div>
            ))}
          </div>
          <p className="text-xs mt-3" style={{ color: 'var(--text-muted)' }}>{money(total)} in total. They have all passed their pay-by time.</p>
          {error && <p role="alert" className="text-xs mt-2" style={{ color: 'var(--brand-crimson)' }}>{error}</p>}
          <button type="button" onClick={() => void remindAll()} disabled={busy || left.length === 0} data-testid="remind-send"
            className="flex items-center justify-center w-full rounded-2xl mt-4 text-[14.5px] font-extrabold disabled:opacity-60" style={{ minHeight: 48, background: '#d4f53c', color: '#17240a' }}>
            {busy ? 'Sending…' : someSent ? `Remind everyone left (${counts.friends} ${counts.friends === 1 ? 'friend' : 'friends'}${counts.organisers > 0 ? ` and ${counts.organisers} ${counts.organisers === 1 ? 'organiser' : 'organisers'}` : ''})` : reminderButton(counts)}
          </button>
        </Dialog>
      )}
    </>
  )
}

// Unpaid shares (or, in Manager mode, all of them): tapping the row opens them right here, grouped by game, so a friend
// on three games shows under each game with its own pay-by time. Amounts and the total only show when this person
// sees money; Remind (one, or everyone at once) only shows when they are allowed to send reminders.
export type UnpaidLine = { id: string; playerName: string; organiserName: string | null; courtName: string; date: string; startTime: string; ageDays: number; amount: number | null; payBy?: string | null; overdue?: boolean }
const AVATAR = ['#d4f53c', '#7cc4ff', '#f0a36b', '#c4a8ff', '#5fd3a5', '#ff9db5']
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('') || '?'
const avatarColour = (name: string) => AVATAR[Array.from(name).reduce((n, c) => n + c.charCodeAt(0), 0) % AVATAR.length]
export function UnpaidRow({ currency, lines, title, text, bubble, canRemind }: {
  currency: CurrencyCode; lines: UnpaidLine[]; title: string; text: string; bubble?: React.ReactNode; canRemind: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [one, setOne] = useState<Record<string, 'busy' | 'sent' | 'error'>>({})
  const [allBusy, setAllBusy] = useState(false)
  async function post(id: string): Promise<{ summary?: string } | null> {
    try {
      const res = await fetch('/api/admin/remind-shares', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
      return res.ok ? await res.json().catch(() => ({})) : null
    } catch { return null }
  }
  async function remind(id: string) {
    setOne(o => ({ ...o, [id]: 'busy' }))
    const d = await post(id)
    setOne(o => ({ ...o, [id]: d ? 'sent' : 'error' }))
    // Say who was told, so a tap on Remind is never a mystery.
    if (d) toast.success(d.summary ?? 'Reminder sent.', { duration: 6000 })
    else toast.error('We could not send that reminder. Please try again in a moment.')
  }
  const left = lines.filter(l => one[l.id] !== 'sent')
  const people = (ls: UnpaidLine[]) => new Set(ls.map(l => l.playerName)).size
  async function remindAll() {
    setAllBusy(true)
    let failed = 0
    for (const l of left) {
      setOne(o => ({ ...o, [l.id]: 'busy' }))
      const d = await post(l.id)
      if (!d) failed++
      setOne(o => ({ ...o, [l.id]: d ? 'sent' : 'error' }))
    }
    setAllBusy(false)
    const n = people(left)
    if (failed === 0) toast.success(`${n} ${n === 1 ? 'person has' : 'people have'} been reminded in the app.`, { duration: 6000 })
    else toast.error(`${failed} of ${left.length} reminders could not be sent. Tap Try again on those.`)
    router.refresh()
  }
  const ago = (d: number) => d === 0 ? 'joined today' : d === 1 ? 'joined yesterday' : `joined ${d} days ago`
  const money = (n: number) => formatPrice(n, currency)
  const showMoney = lines.some(l => l.amount !== null)
  const total = lines.reduce((n, l) => n + (l.amount ?? 0), 0)
  // One card per game: same court, day and start time.
  const games: { key: string; lines: UnpaidLine[] }[] = []
  for (const l of lines) {
    const key = `${l.courtName}|${l.date}|${l.startTime}`
    const g = games.find(x => x.key === key)
    if (g) g.lines.push(l); else games.push({ key, lines: [l] })
  }
  games.sort((a, b) => (a.lines[0].date + a.lines[0].startTime).localeCompare(b.lines[0].date + b.lines[0].startTime))
  return (
    <>
      {/* Looks exactly like the other Needs attention rows; it opens the list instead of going to another page. */}
      <button type="button" onClick={() => setOpen(true)} data-testid="unpaid-row" aria-haspopup="dialog"
        className="flex items-center gap-3 p-4 rounded-[16px] mb-2 min-w-0 w-full text-left" style={{ minHeight: 60, background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
        <span aria-hidden className="inline-flex items-center justify-center rounded-[11px] font-extrabold shrink-0" style={{ width: 34, height: 34, background: 'var(--brand-crimson-muted)', color: 'var(--brand-crimson)' }}>$</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-bold" style={{ color: 'var(--text-primary)' }}>{title}</span>
          <span className="block text-[12.5px] mt-0.5 font-semibold" style={{ color: 'var(--text-muted)' }}>{text}</span>
        </span>
        {bubble && <span className="shrink-0">{bubble}</span>}
        <span aria-hidden className={`${bubble ? '' : 'ml-auto '}text-lg`} style={{ color: 'var(--text-subtle)' }}>›</span>
      </button>
      {open && (
        <Dialog label="Unpaid shares" onClose={() => { if (!allBusy) setOpen(false) }}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold uppercase" style={{ color: 'var(--text-muted)', letterSpacing: '0.14em' }}>Unpaid shares</div>
              <div className="flex items-baseline flex-wrap gap-x-2.5 mt-1">
                <span className="text-[30px] font-black leading-none" style={{ color: 'var(--text-primary)', letterSpacing: '-0.02em' }} data-testid="unpaid-total">{showMoney ? money(total) : lines.length}</span>
                <span className="text-[13.5px] font-bold" style={{ color: 'var(--text-muted)' }}>
                  {showMoney ? '' : `${lines.length === 1 ? 'share' : 'shares'} · `}owed by {people(lines)} {people(lines) === 1 ? 'person' : 'people'}{showMoney ? ` · ${lines.length} ${lines.length === 1 ? 'share' : 'shares'}` : ''}
                </span>
              </div>
            </div>
            <button type="button" onClick={() => setOpen(false)} disabled={allBusy} aria-label="Close" data-testid="unpaid-close"
              className="shrink-0 inline-flex items-center justify-center rounded-full text-lg leading-none" style={{ width: 36, height: 36, background: 'var(--bg-raised)', color: 'var(--text-muted)' }}>×</button>
          </div>
          <p className="text-[12.5px] mt-2 leading-snug" style={{ color: 'var(--text-muted)' }}>The app reminds them by itself before their pay-by time.{canRemind ? ' Nudge now if you’d rather not wait.' : ''}</p>
          <div className="mt-4 flex flex-col gap-2.5" data-testid="unpaid-list">
            {games.map(g => {
              const f = g.lines[0]
              const late = g.lines.some(l => l.overdue)
              return (
                <div key={g.key} className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)' }} data-testid="unpaid-game">
                  <div className="flex items-center gap-2.5 px-3.5 py-3" style={{ borderBottom: '1px solid var(--border)' }}>
                    <span aria-hidden className="inline-flex items-center justify-center rounded-[9px] shrink-0" style={{ width: 30, height: 30, background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)' }}><CalendarIcon size={15} /></span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{f.courtName} · {formatDate(f.date)} · {fmtClock(String(f.startTime))}</div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                        <StatusDot kind={late ? 'late' : 'owe'} testId="unpaid-payby" text={late ? 'Overdue' : f.payBy ? `Pay by ${f.payBy}` : 'Pay before play'} />
                        {f.organiserName && <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>Booked by {f.organiserName}</span>}
                      </div>
                    </div>
                  </div>
                  {g.lines.map(l => (
                    <div key={l.id} className="flex items-center gap-2.5 px-3.5 py-2.5" style={{ borderTop: '1px solid var(--border)' }} data-testid="unpaid-line">
                      <span aria-hidden className="inline-flex items-center justify-center rounded-full shrink-0 text-[11.5px] font-black" style={{ width: 32, height: 32, background: avatarColour(l.playerName), color: '#0b1220' }}>{initials(l.playerName)}</span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[14px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>{l.playerName}</div>
                        <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{ago(l.ageDays)}</div>
                      </div>
                      {l.amount !== null && <StatusDot kind={l.overdue ? 'late' : 'owe'} testId="unpaid-amount" text={money(l.amount)} />}
                      {canRemind && (one[l.id] === 'sent'
                        ? <span className="shrink-0 rounded-full px-3 text-[12.5px] font-extrabold inline-flex items-center" style={{ minHeight: 34, background: 'var(--brand-green-muted)', color: 'var(--brand-green)' }} data-testid="unpaid-reminded">Reminded</span>
                        : <button type="button" onClick={() => void remind(l.id)} disabled={allBusy || one[l.id] === 'busy'} data-testid="unpaid-remind" aria-label={`Remind ${l.playerName}`}
                            className="shrink-0 rounded-full px-3 text-[12.5px] font-extrabold disabled:opacity-60" style={{ minHeight: 34, background: 'transparent', color: one[l.id] === 'error' ? 'var(--brand-crimson)' : 'var(--text-primary)', border: '1.5px solid var(--border-strong, var(--border))' }}>
                            {one[l.id] === 'busy' ? 'Sending…' : one[l.id] === 'error' ? 'Try again' : 'Remind'}
                          </button>)}
                    </div>
                  ))}
                </div>
              )
            })}
          </div>
          {!canRemind && <p className="text-xs mt-3" style={{ color: 'var(--text-muted)' }}>The investor can send reminders too. Otherwise they go out by themselves.</p>}
          <div className="flex gap-2.5 mt-4">
            {canRemind && (
              <button type="button" onClick={() => void remindAll()} disabled={allBusy || left.length === 0} data-testid="unpaid-remind-all"
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-full text-[14.5px] font-extrabold disabled:opacity-60" style={{ minHeight: 48, background: '#d4f53c', color: '#17240a' }}>
                <BellIcon size={16} />{allBusy ? 'Sending…' : left.length === 0 ? 'Everyone reminded' : `Remind all ${people(left)}`}
              </button>
            )}
            <button type="button" onClick={() => setOpen(false)} disabled={allBusy} data-testid="unpaid-done"
              className={`${canRemind ? '' : 'flex-1 '}rounded-full px-5 text-[14.5px] font-extrabold disabled:opacity-60`} style={{ minHeight: 48, color: 'var(--text-primary)', border: '1.5px solid var(--border)' }}>Done</button>
          </div>
        </Dialog>
      )}
    </>
  )
}

export function FillButton({ venueSlug, gap, bounds, autoOpen, hero }: {
  venueSlug: string; gap: FillGap; bounds: { from: string; to: string }; autoOpen: boolean; hero?: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(autoOpen)
  const [sent, setSent] = useState(false)
  useEffect(() => { if (autoOpen) setOpen(true) }, [autoOpen])
  return (
    <>
      {sent
        ? <span data-testid="fill-row" data-done="true" className="shrink-0 rounded-full px-3 py-1.5 text-[12px] font-extrabold" style={hero ? { background: '#ffffff26', color: '#ffffff' } : { background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)' }}>✓ Offer sent · {gap.from}–{gap.to}</span>
        : <span data-testid="fill-row" data-done="false" className="shrink-0"><Action testid="fill-them" hero={hero} onClick={() => setOpen(true)}>Fill them</Action></span>}
      {open && <OfferSheet venueSlug={venueSlug} date={gap.date} from={gap.from} to={gap.to} bounds={bounds} onClose={() => setOpen(false)} onSent={() => { setOpen(false); setSent(true); router.refresh() }} />}
    </>
  )
}
