'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import ClubShell, { clubCard } from '@/components/club/ClubShell'
import PageHero from '@/components/ui/PageHero'

const empty = { clubName: '', country: '', city: '', address: '', courts: '', phone: '', contactName: '', email: '', website: '' }

export default function StartClubForm() {
  const [f, setF] = useState(empty)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ field?: string; message: string } | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement>) => setF(p => ({ ...p, [k]: e.target.value }))

  // A missed or wrong field: its message sits right under it, and the cursor goes there.
  useEffect(() => { if (error?.field) document.getElementById(`f-${error.field}`)?.focus() }, [error])

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null)
    try {
      const res = await fetch('/api/club-requests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) setError({ field: d.field, message: d.error ?? 'We could not send that. Please try again.' })
      else setDone(f.email)
    } catch { setError({ message: 'We could not send that. Check your connection and try again.' }) } finally { setBusy(false) }
  }

  if (done) {
    return (
      <ClubShell>
        <div className="rounded-2xl p-6" style={clubCard} data-testid="request-sent">
          <div className="w-12 h-12 rounded-full grid place-items-center mb-4" style={{ background: '#d4f53c', color: '#17240a' }} aria-hidden>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>
          </div>
          <h1 className="text-[23px] font-bold leading-tight mb-2" style={{ color: 'var(--text-primary)' }}>Thanks, we have your request</h1>
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>We will check <b>{f.clubName}</b> and email {done} within one working day with a link to set your password.</p>
          <p className="text-sm mt-5" style={{ color: 'var(--text-subtle)' }}>Not a club? <Link href="/auth/signup" className="font-semibold" style={{ color: 'var(--brand-primary-text)' }}>Sign up as a player</Link></p>
        </div>
      </ClubShell>
    )
  }

  const field = (k: keyof typeof empty, label: string, props: any = {}) => (
    <div>
      <label className="label" htmlFor={`f-${k}`}>{label}</label>
      <input id={`f-${k}`} className="input" value={f[k]} onChange={set(k)} aria-invalid={error?.field === k}
        aria-describedby={error?.field === k ? `f-${k}-error` : undefined} {...props} />
      {error?.field === k && <p id={`f-${k}-error`} role="alert" className="text-sm mt-1.5" style={{ color: 'var(--brand-crimson)' }} data-testid="request-error">{error.message}</p>}
    </div>
  )
  return (
    <ClubShell wide>
      <PageHero kicker="PadelTech for clubs" title={['Bring', 'your club']} lead="Tell us about your club. We check every new club and email you within one working day." className="mb-4" />
      <div className="rounded-[22px] p-5 sm:p-6" style={{ ...clubCard, boxShadow: 'var(--shadow-float)' }}>
        <form onSubmit={submit} className="space-y-4" noValidate>
          {field('clubName', 'Club name', { autoComplete: 'organization', required: true, placeholder: 'e.g. Harbourside Padel' })}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{field('country', 'Country', { required: true, placeholder: 'e.g. New Zealand' })}{field('city', 'City', { required: true, placeholder: 'e.g. Auckland' })}</div>
          {field('address', 'Club address', { autoComplete: 'street-address', placeholder: 'e.g. 12 Main Street, Takapuna' })}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{field('courts', 'Number of courts', { inputMode: 'numeric', placeholder: 'e.g. 4' })}{field('phone', 'Your phone', { type: 'tel', autoComplete: 'tel', placeholder: 'e.g. 021 123 4567' })}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{field('contactName', 'Your name', { autoComplete: 'name', required: true, placeholder: 'e.g. Jo Patel' })}{field('email', 'Work email', { type: 'email', autoComplete: 'email', required: true, placeholder: 'e.g. you@yourclub.com' })}</div>
          {/* A field only bots fill in. */}
          <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px' }}><label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} /></label></div>
          {error && !error.field && <p role="alert" className="text-sm" style={{ color: 'var(--brand-crimson)' }} data-testid="request-error">{error.message}</p>}
          <button type="submit" disabled={busy} className="btn-main rounded-full">{busy ? 'Sending…' : 'Send request'}</button>
          <p className="text-xs" style={{ color: 'var(--text-subtle)' }}>No password yet. You set it when we approve your club.</p>
        </form>
      </div>
      <p className="text-center text-sm mt-4" style={{ color: 'var(--text-muted)' }}>
        Already on a club team? <Link href="/club/login" className="font-semibold" style={{ color: 'var(--brand-primary-text)' }}>Club log in</Link>
      </p>
    </ClubShell>
  )
}
