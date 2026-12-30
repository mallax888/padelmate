'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import toast from 'react-hot-toast'
import { authWords } from '@/lib/auth-words'
import AuthShell, { AuthCard, authLink, useArrivingClub } from '@/components/auth/AuthShell'

export default function ForgotPasswordPage() {
  const supabase = createClient()
  const club = useArrivingClub()
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  // Opened from the club log in: go back there, not to the players' one. Read after mount (the server has no address bar).
  const [fromClub, setFromClub] = useState(false)
  useEffect(() => { setFromClub(new URLSearchParams(window.location.search).get('from') === 'club') }, [])

  const send = async () => {
    setLoading(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/reset-password`,
    })
    if (error) toast.error(authWords(error))
    else setSent(true)
    setLoading(false)
  }
  const handleReset = (e: React.FormEvent) => { e.preventDefault(); send() }

  return (
    <AuthShell title="Forgot your password?" subtitle="We'll email you a link to set a new one." club={club} forClubs={fromClub}
      back={fromClub ? { href: '/club/login', label: 'Back to club log in' } : { href: '/auth/login', label: 'Back to log in' }}>
      {sent ? (
        <div className="rounded-[20px] p-5 text-center" data-testid="reset-sent"
          style={{ background: 'linear-gradient(180deg, rgba(31,154,95,.14), rgba(31,154,95,.04))', border: '1px solid rgba(31,154,95,.45)' }}>
          <div className="inline-flex items-center justify-center rounded-2xl text-[24px] font-black" style={{ width: 52, height: 52, background: 'rgba(31,154,95,.28)', color: 'var(--go-text)' }} aria-hidden>✓</div>
          <div className="text-[18px] font-black mt-2.5">Check your email</div>
          <p className="text-[13px] mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            We sent a link to <b style={{ color: 'var(--text-primary)' }}>{email}</b>.<br />Not there in a minute? Check your spam folder.
          </p>
          <button type="button" onClick={send} disabled={loading} className="w-full mt-4 py-3.5 rounded-2xl text-[14.5px] font-extrabold"
            style={{ border: '1px solid var(--border)', color: 'var(--text-primary)', background: 'transparent' }} data-testid="reset-again">
            {loading ? 'Sending…' : 'Send it again'}
          </button>
          <button type="button" onClick={() => setSent(false)} className="mt-3 text-[12.5px]" style={authLink}>Use a different email</button>
        </div>
      ) : (
        <AuthCard>
          <form onSubmit={handleReset}>
            <label className="auth-label" htmlFor="reset-email">Email</label>
            <input id="reset-email" type="email" className="auth-input" placeholder="you@example.com" value={email}
              onChange={e => setEmail(e.target.value)} required autoComplete="email" />
            <button type="submit" className="btn-main btn-main-lime mt-4" style={{ borderRadius: 16 }} disabled={loading}>
              {loading ? 'Sending…' : 'Send me a link'}
            </button>
          </form>
        </AuthCard>
      )}
    </AuthShell>
  )
}
