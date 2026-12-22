'use client'
import { whyNot } from '@/lib/why'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { RUN_BY, RUN_BY_TEXT, needsManager, type RunBy } from '@/lib/owner-start'

// The owner's set-up, three short steps: who runs the club, invite your manager, connect your bank. Everything else
// (courts, hours, prices, players) is the manager's.
type Step = 'who' | 'manager' | 'bank'
const CARD = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const
const MUTED = { color: 'var(--text-muted)' } as const

export default function OwnerWelcome({ venue, initialRunBy, bankOn, bankDone, managerDone, homeFor }: {
  venue: { slug: string; name: string }; initialRunBy: RunBy | null; bankOn: boolean; bankDone: boolean; managerDone: boolean
  homeFor: Record<RunBy, string>
}) {
  const router = useRouter()
  const [runBy, setRunBy] = useState<RunBy | null>(initialRunBy)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [invited, setInvited] = useState<string | null>(null)
  const steps: Step[] = ['who', ...(needsManager(runBy) && !managerDone ? ['manager' as Step] : []), ...(bankOn && !bankDone ? ['bank' as Step] : [])]
  const [step, setStep] = useState<Step>('who')
  const at = steps.indexOf(step)
  const finish = () => router.push(runBy ? homeFor[runBy] : '/admin/money')
  const next = () => { const n = steps[at + 1]; if (n) { setError(null); setStep(n) } else finish() }

  async function post(url: string, body: object): Promise<any | null> {
    setBusy(true); setError(null)
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) { setError(d.error ?? 'Could not save. Please try again.'); return null }
      return d
    } catch { setError('Could not save. Check your connection and try again.'); return null } finally { setBusy(false) }
  }
  const saveWho = async () => {
    if (!runBy) return
    if (!(await post('/api/admin/club-setup', { venueSlug: venue.slug, runBy }))) return
    // Work out the next step from the fresh answer (an owner at the desk skips the manager).
    const after: Step[] = [...(needsManager(runBy) && !managerDone ? ['manager' as Step] : []), ...(bankOn && !bankDone ? ['bank' as Step] : [])]
    if (after[0]) setStep(after[0]); else finish()
  }
  const invite = async () => {
    const d = await post('/api/admin/team/invite', { email, role: 'staff', scope: { kind: 'club', venueSlug: venue.slug } })
    if (d) { setInvited(email); setEmail('') }
  }

  return (
    <div className="w-full max-w-[520px] mx-auto" data-testid="owner-welcome" data-step={step}>
      <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: 'var(--text-subtle)' }}>Set up {venue.name} · {at + 1} of {steps.length}</div>
      <div className="flex gap-1.5 mt-2 mb-5" aria-hidden>{steps.map((s, i) => <i key={s} className="h-[5px] flex-1 rounded-full" style={{ background: i <= at ? 'var(--brand-primary)' : 'var(--bg-raised)' }} />)}</div>

      {step === 'who' && <>
        <h1 className="text-[26px] font-extrabold leading-tight" style={{ color: 'var(--text-primary)' }}>Who runs the club day to day?</h1>
        <p className="text-[14.5px] mt-2 mb-5" style={MUTED}>We&apos;ll set up your menu to match. You can change this any time.</p>
        <div role="radiogroup" aria-label="Who runs the club" className="flex flex-col gap-3">
          {RUN_BY.map(r => (
            <button key={r} type="button" role="radio" aria-checked={runBy === r} onClick={() => setRunBy(r)} data-testid={`run-by-${r}`}
              className="rounded-[18px] p-4 grid items-center gap-3 text-left" style={{ gridTemplateColumns: '44px 1fr 24px', ...CARD, ...(runBy === r ? { border: '2px solid var(--brand-primary)', background: 'var(--brand-primary-muted)' } : { borderWidth: 2 }) }}>
              <span className="w-11 h-11 rounded-[13px] grid place-items-center text-[22px]" style={{ background: 'var(--bg-raised)' }} aria-hidden>{RUN_BY_TEXT[r].icon}</span>
              <span><span className="block text-[16px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{RUN_BY_TEXT[r].title}</span><span className="block text-[13px] mt-0.5" style={MUTED}>{RUN_BY_TEXT[r].text}</span></span>
              <span aria-hidden className="w-[22px] h-[22px] rounded-full" style={runBy === r ? { border: '7px solid var(--brand-primary)' } : { border: '2px solid var(--text-subtle)' }} />
            </button>
          ))}
        </div>
        <button type="button" {...whyNot(!busy && !runBy && 'Choose who runs the club first', saveWho)} disabled={busy} className="btn-main btn-main-lime mt-6 disabled:opacity-50" data-testid="welcome-continue">{busy ? 'Saving…' : 'Continue'}</button>
      </>}

      {step === 'manager' && <>
        <h1 className="text-[26px] font-extrabold leading-tight" style={{ color: 'var(--text-primary)' }}>Invite your manager</h1>
        <p className="text-[14.5px] mt-2 mb-5" style={MUTED}>They&apos;ll get a link and do the setting up. You don&apos;t need to touch courts, hours or prices.</p>
        {!invited ? <>
          <label className="label" htmlFor="welcome-email">Their email</label>
          <input id="welcome-email" type="email" className="input" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@yourclub.com" autoComplete="off" data-testid="welcome-email" />
        </> : (
          <p className="rounded-[14px] p-4 text-[14px]" style={{ background: 'var(--brand-green-muted)', color: 'var(--text-primary)' }} data-testid="welcome-invited">✓ Invite sent to <b>{invited}</b>. You&apos;ll get a note when they make changes.</p>
        )}
        <div className="rounded-[14px] p-4 my-4 text-[13.5px] leading-relaxed" style={{ background: 'var(--brand-primary-muted)', color: 'var(--text-primary)' }}>
          <b>Your manager sets up:</b> courts, opening hours, prices, coaches, and invites your players.<br /><b>Only you:</b> connect your bank, and decide who sees money.
        </div>
        {!invited
          ? <button type="button" disabled={busy || !email.includes('@')} onClick={invite} className="btn-main btn-main-lime disabled:opacity-50" data-testid="welcome-invite">{busy ? 'Sending…' : 'Send invite'}</button>
          : <button type="button" onClick={next} className="btn-main btn-main-lime" data-testid="welcome-next">Continue</button>}
        {!invited && <button type="button" onClick={next} className="btn-main btn-main-quiet mt-2.5" data-testid="welcome-later">I&apos;ll do it later</button>}
      </>}

      {step === 'bank' && <>
        <h1 className="text-[26px] font-extrabold leading-tight" style={{ color: 'var(--text-primary)' }}>Connect your bank</h1>
        <p className="text-[14.5px] mt-2 mb-5" style={MUTED}>Players pay by card and Stripe pays the money into your bank every few days. It takes about 5 minutes, and only you can do it.</p>
        <Link href={`/admin/setup?venue=${encodeURIComponent(venue.slug)}#payouts`} className="btn-main btn-main-lime" data-testid="welcome-bank">Connect with Stripe</Link>
        <button type="button" onClick={finish} className="btn-main btn-main-quiet mt-2.5" data-testid="welcome-finish">I&apos;ll do it later</button>
      </>}

      {error && <p role="alert" className="text-sm mt-3" style={{ color: 'var(--brand-crimson)' }} data-testid="welcome-error">{error}</p>}
    </div>
  )
}
