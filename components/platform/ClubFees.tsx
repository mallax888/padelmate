'use client'

import { whyNot } from '@/lib/why'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import type { FeeChange } from '@/lib/fee-changes-server'
import { NOTICE_DAYS, dayText, earliestRise, feeText, isRise } from '@/lib/fee-changes'
import { MAX_FEE_PERCENT } from '@/lib/connect-rules'

export type ClubFee = { venueSlug: string; name: string; state: string; percent: number; fixed: number; today: string; waiting: FeeChange | null; history: FeeChange[] }

const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const
const input = { minHeight: 42, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' } as const
const MUTED = { color: 'var(--text-muted)' } as const

// PadelTech's fee for each club that has started connecting Stripe. Changes are scheduled with notice, confirmed before
// saving, and kept as history. `canChange` false: this person isn't named in PLATFORM_ADMIN_EMAILS.
export default function ClubFees({ clubs, canChange, historyReady, myEmail = null, namesSet = false }: { clubs: ClubFee[]; canChange: boolean; historyReady: boolean; myEmail?: string | null; namesSet?: boolean }) {
  return (
    <div data-testid="club-fees">
      <h2 className="text-[11.5px] font-extrabold uppercase mb-1.5 ml-0.5" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)', border: 0, padding: 0 }}>PadelTech&apos;s fee, per club</h2>
      <p className="text-xs mb-3 leading-relaxed" style={MUTED}>
        Taken from each card payment to a club; the club pays Stripe&apos;s own card fee. A higher fee needs {NOTICE_DAYS} days&apos; notice and the investor is told straight away; a lower fee can start today. Never more than {MAX_FEE_PERCENT}%.
      </p>
      {!historyReady && <p className="text-sm rounded-2xl p-4 mb-3" style={{ ...card, ...MUTED }}>Fee changes are switched off until database update 058 is run.</p>}
      {historyReady && !canChange && (
        <p className="text-sm rounded-2xl p-4 mb-3" data-testid="fees-locked" style={{ background: 'var(--amber-muted)', border: '1px solid rgba(245,158,11,.45)', color: 'var(--text-primary)' }}>
          <b>Fees are locked.</b> {namesSet
            ? <>PLATFORM_ADMIN_EMAILS is set in Vercel, but it doesn&apos;t include the email you&apos;re logged in with{myEmail ? <> (<b>{myEmail}</b>)</> : null}. Check the spelling matches exactly, save, then Redeploy.</>
            : <>Add your email{myEmail ? <> (<b>{myEmail}</b>)</> : null} as <b>PLATFORM_ADMIN_EMAILS</b> in Vercel (Settings › Environment Variables), then Redeploy. Until a redeploy, the new setting isn&apos;t used.</>}
        </p>
      )}
      {clubs.length === 0
        ? <p className="text-sm rounded-2xl p-4" style={{ ...card, ...MUTED }}>No club has started connecting Stripe yet.</p>
        : <div className="grid gap-3">{clubs.map(c => <Row key={c.venueSlug} club={c} canChange={canChange && historyReady} />)}</div>}
    </div>
  )
}

function Row({ club, canChange }: { club: ClubFee; canChange: boolean }) {
  const router = useRouter()
  const current = { percent: club.percent, fixed: club.fixed }
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [percent, setPercent] = useState(String(club.percent))
  const [fixed, setFixed] = useState(String(club.fixed))
  const [startsOn, setStartsOn] = useState(earliestRise(club.today))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const next = { percent: Number(percent), fixed: Number(fixed || 0) }
  const rise = isRise(current, next)
  const tooSoon = rise && startsOn < earliestRise(club.today)

  const send = async (body: object, done: string) => {
    setBusy(true)
    const res = await fetch('/api/platform/club-fees', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { toast.error(d.error ?? 'Could not save.'); return false }
    toast.success(done); setOpen(false); setConfirm(false); router.refresh(); return true
  }

  return (
    <div className="rounded-2xl px-4 py-4" style={card} data-testid={`fee-${club.venueSlug}`}>
      <div className="flex items-center gap-3 flex-wrap">
        <span className="font-extrabold text-[15px]" style={{ color: 'var(--text-primary)' }}>{club.name}</span>
        <span className="text-xs" style={MUTED}>{club.state === 'ready' ? 'Connected' : club.state === 'checking' ? 'Stripe is checking' : 'Not finished'}</span>
        <span className="ml-auto text-[20px] font-black" data-testid="fee-now" style={{ color: 'var(--text-primary)' }}>{feeText(current)}</span>
      </div>

      {club.waiting && (
        <div className="mt-3 rounded-xl px-3.5 py-3 flex items-center gap-3 flex-wrap" data-testid="fee-waiting" style={{ background: 'var(--brand-primary-muted)', border: '1px solid var(--brand-primary)' }}>
          <span className="text-[13.5px] min-w-0 flex-1" style={{ color: 'var(--text-primary)' }}>
            Changing to <b>{feeText(club.waiting.to)}</b> on <b>{dayText(club.waiting.startsOn)}</b>. Investors told {dayText(club.waiting.announcedAt.slice(0, 10))}.
          </span>
          {canChange && <button type="button" disabled={busy} data-testid="fee-cancel" onClick={() => void send({ action: 'cancel', id: club.waiting!.id }, 'Change cancelled')}
            className="rounded-xl px-3.5 text-[13px] font-extrabold" style={{ minHeight: 40, background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>Cancel change</button>}
        </div>
      )}

      {canChange && !club.waiting && !open && (
        <button type="button" data-testid="fee-change" onClick={() => setOpen(true)} className="mt-3 text-[13px] font-extrabold" style={{ color: 'var(--brand-primary-text)' }}>Change fee…</button>
      )}

      {open && !confirm && (
        <div className="mt-3 flex flex-col gap-3" data-testid="fee-form">
          <div className="flex items-end gap-3 flex-wrap">
            <label className="text-xs font-bold" style={MUTED}>New fee %
              <input aria-label={`New fee percent for ${club.name}`} data-testid="fee-percent" inputMode="decimal" value={percent} onChange={e => setPercent(e.target.value.replace(/[^0-9.]/g, '').slice(0, 5))} className="block mt-1 rounded-xl px-3 text-sm w-24" style={input} />
            </label>
            <label className="text-xs font-bold" style={MUTED}>Plus fixed per payment
              <input aria-label={`Fixed fee for ${club.name}`} inputMode="decimal" value={fixed} onChange={e => setFixed(e.target.value.replace(/[^0-9.]/g, '').slice(0, 5))} className="block mt-1 rounded-xl px-3 text-sm w-24" style={input} />
            </label>
            <label className="text-xs font-bold" style={MUTED}>Starts on
              <input type="date" aria-label="Starts on" data-testid="fee-starts" value={startsOn} min={club.today} onChange={e => setStartsOn(e.target.value)} className="block mt-1 rounded-xl px-3 text-sm" style={input} />
            </label>
          </div>
          <label className="text-xs font-bold" style={MUTED}>Note to the investor (optional)
            <input value={note} onChange={e => setNote(e.target.value.slice(0, 300))} placeholder="e.g. Launch pricing ends" className="block mt-1 rounded-xl px-3 text-sm w-full" style={input} />
          </label>
          {tooSoon && <p className="text-[12.5px]" style={{ color: 'var(--busy-amber)' }}>A higher fee needs {NOTICE_DAYS} days&apos; notice: the earliest start is {dayText(earliestRise(club.today))}.</p>}
          <div className="flex gap-2">
            <button type="button" data-testid="fee-continue" {...whyNot(tooSoon ? `A higher fee needs ${NOTICE_DAYS} days' notice. Pick a later start date` : !percent && 'Enter the new fee first', () => setConfirm(true))} className="rounded-xl px-4 text-sm font-extrabold" style={{ minHeight: 42, background: '#d4f53c', color: '#17240a' }}>Continue</button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-xl px-4 text-sm font-bold" style={{ minHeight: 42, ...input }}>Back</button>
          </div>
        </div>
      )}

      {open && confirm && (
        <div className="mt-3 rounded-xl p-4" data-testid="fee-confirm" style={{ background: rise ? 'var(--amber-muted)' : 'var(--brand-green-muted)', border: `1px solid ${rise ? 'rgba(245,158,11,.45)' : 'rgba(34,176,108,.45)'}` }}>
          <div className="text-[15px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{club.name}: {feeText(current)} → {feeText(next)} from {dayText(startsOn)}</div>
          <p className="text-[13px] mt-1" style={MUTED}>The investor is emailed and told in the app now. Payments before then keep the old fee. {startsOn === club.today ? 'It starts straight away.' : 'It starts by itself on that day.'}</p>
          <div className="flex gap-2 mt-3">
            <button type="button" data-testid="fee-confirm-go" disabled={busy} onClick={() => void send({ venueSlug: club.venueSlug, percent, fixed, startsOn, note }, startsOn === club.today ? 'New fee is on, and the investor has been told' : 'Change scheduled, and the investor has been told')}
              className="rounded-xl px-4 text-sm font-extrabold disabled:opacity-50" style={{ minHeight: 42, background: '#d4f53c', color: '#17240a' }}>{busy ? 'Saving…' : 'Confirm and tell the investor'}</button>
            <button type="button" onClick={() => setConfirm(false)} className="rounded-xl px-4 text-sm font-bold" style={{ minHeight: 42, ...input }}>Back</button>
          </div>
        </div>
      )}

      {club.history.length > 0 && (
        <details className="mt-3" data-testid="fee-history">
          <summary className="text-[12.5px] font-bold cursor-pointer" style={MUTED}>Fee history ({club.history.length})</summary>
          <div className="mt-2 flex flex-col">
            {club.history.map(h => (
              <div key={h.id} className="flex justify-between gap-3 py-2 text-[13px]" style={{ borderTop: '1px solid var(--border)' }}>
                <span style={{ color: 'var(--text-primary)' }}>{feeText(h.from)} → <b>{feeText(h.to)}</b>{h.note ? <span style={MUTED}> · {h.note}</span> : null}</span>
                <span className="text-right shrink-0" style={MUTED}>{h.cancelledAt ? 'Cancelled' : h.appliedAt ? `Started ${dayText(h.startsOn)}` : `Starts ${dayText(h.startsOn)}`} · told {dayText(h.announcedAt.slice(0, 10))}</span>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}
