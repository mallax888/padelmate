'use client'
// "Be first to know" on a coming-soon club's page: signed in, one tap; signed out, their email.
import { useState } from 'react'

export default function SoonSignup({ slug, name, signedIn, waiting: initial }: { slug: string; name: string; signedIn: boolean; waiting: boolean }) {
  const [email, setEmail] = useState('')
  const [done, setDone] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function send(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null)
    const res = await fetch('/api/club-soon/notify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: slug, email }) }).catch(() => null)
    const d = res ? await res.json().catch(() => ({})) : {}
    setBusy(false)
    if (!res?.ok) setError(d.error ?? 'Could not save that. Please try again.'); else setDone(true)
  }
  return (
    <div className="rounded-[20px] p-5 mt-3.5" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }} data-testid="soon-signup">
      <div className="text-[16px] font-black">Be first to know</div>
      {done ? (
        <p className="text-[13.5px] mt-1.5 font-bold" style={{ color: '#22b06c' }} data-testid="soon-signup-done">✓ We&apos;ll tell you the day {name} opens on PadelTech.</p>
      ) : (
        <form onSubmit={send}>
          <p className="text-[13px] mt-1 mb-3.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>We&apos;ll email you the day {name} opens on PadelTech. Nothing else.</p>
          {!signedIn && <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" className="auth-input mb-2.5" data-testid="soon-email" />}
          <button type="submit" disabled={busy} className="btn-main btn-main-lime disabled:opacity-60" style={{ borderRadius: 16 }} data-testid="soon-submit">{busy ? 'Saving…' : 'Tell me when it opens'}</button>
          {error && <p role="alert" className="text-[13px] mt-2" style={{ color: 'var(--brand-crimson)' }}>{error}</p>}
        </form>
      )}
    </div>
  )
}
