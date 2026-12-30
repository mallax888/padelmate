'use client'
import GoogleButton, { googleOn } from '@/components/auth/GoogleButton'
import { appleInApp } from '@/lib/native-app'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { CHECK_EMAIL_KEY, nextQuery, returnTarget } from '@/lib/return-to'
import { authWords, notConfirmed } from '@/lib/auth-words'
import AuthShell, { AuthProblem, EyeButton, authLink, useArrivingClub } from '@/components/auth/AuthShell'

const LAST_KEY = 'pt-login-with' // remembers that this browser logs in with email, so the form opens straight away
// Set on a phone that has Face ID / fingerprint sign-in (set up in the profile, or used here before). Only then is the
// Face ID button offered: on a phone without it the button did nothing useful, and it was the first thing people saw.
const PASSKEY_HERE_KEY = 'pt-passkey-here'

export default function LoginPage() {
  const supabase = createClient()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [passkeyLoading, setPasskeyLoading] = useState(false)
  // Read after mount: the server render has no window, so deciding this while rendering
  // shows the fingerprint button in the browser but not in the server's HTML (a hydration mismatch).
  const [passkeySupported, setPasskeySupported] = useState(false)
  useEffect(() => {
    let here = false
    try { here = localStorage.getItem(PASSKEY_HERE_KEY) === '1' } catch { /* private window */ }
    setPasskeySupported(!!window.PublicKeyCredential && here)
  }, [])
  // Carried onto the sign-up link so someone who came here from an invite
  // doesn't lose it by choosing to make an account instead. Read after mount:
  // the server render has no window, and a link whose href differs between
  // server and browser is a hydration warning.
  const club = useArrivingClub()
  const [signupQuery, setSignupQuery] = useState('')
  useEffect(() => { setSignupQuery(nextQuery()) }, [])
  // Just signed up: say where the confirmation email went, and fill in the address.
  const [checkEmail, setCheckEmail] = useState<string | null>(null)
  const [link, setLink] = useState<'expired' | 'nearly' | 'again' | null>(null) // a link from an email (or Google) that didn't work
  const [problem, setProblem] = useState<string | null>(null)
  const [unconfirmed, setUnconfirmed] = useState(false)
  useEffect(() => {
    const check = new URLSearchParams(window.location.search).get('check')
    if (check === 'expired' || check === 'nearly' || check === 'again') { setLink(check); return }
    if (check !== 'email') return
    let sent = ''
    try { sent = sessionStorage.getItem(CHECK_EMAIL_KEY) ?? '' } catch { /* private window */ }
    setCheckEmail(sent)
    if (sent) setEmail(sent)
  }, [])
  // Already logged in on this browser: straight on to where they were going. Checked with the server, and at most once in a
  // while, so a login that only half works can never bounce back and forth.
  useEffect(() => {
    void (async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session || (await supabase.auth.getUser()).error) return
      try { if (Date.now() - Number(sessionStorage.getItem('pt-onward') ?? 0) < 15000) return; sessionStorage.setItem('pt-onward', String(Date.now())) } catch { return }
      window.location.replace(returnTarget())
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [resending, setResending] = useState(false)
  const resend = async () => {
    setResending(true)
    const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim() })
    setResending(false)
    if (error) toast.error(authWords(error)); else toast.success('Sent. Check your email.')
  }
  // One tap first (log in B): Face ID and Google up front, email behind "Log in with email". The email form opens
  // straight away when there is nothing else to tap, when the link asks for it (?with=email), after signing up, or when
  // this browser logged in with email last time.
  const [withEmail, setWithEmail] = useState(false)
  useEffect(() => {
    let last = ''
    try { last = localStorage.getItem(LAST_KEY) ?? '' } catch { /* private window */ }
    const q = new URLSearchParams(window.location.search)
    if (q.get('with') === 'email' || q.get('check') || last === 'email' || (!googleOn() && !appleInApp() && !window.PublicKeyCredential)) setWithEmail(true)
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true); setProblem(null); setUnconfirmed(false)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      if (notConfirmed(error)) setUnconfirmed(true)
      else setProblem(authWords(error))
    } else {
      // Someone who has only just signed up (and confirmed their email) is new here, not back.
      let firstTime = false
      try { firstTime = !!sessionStorage.getItem(CHECK_EMAIL_KEY); sessionStorage.removeItem(CHECK_EMAIL_KEY) } catch { /* private window */ }
      try { localStorage.setItem(LAST_KEY, 'email') } catch { /* private window */ }
      toast.success(firstTime ? 'Welcome to PadelTech!' : 'Welcome back!')
      // A full page load, so the server sends them on (to the welcome steps if they haven't finished joining) with no
      // flash of the page in between.
      window.location.assign(returnTarget())
    }
    setLoading(false)
  }

  const handlePasskeyLogin = async () => {
    setPasskeyLoading(true)
    try {
      const { data, error } = await supabase.auth.signInWithPasskey()
      if (error) {
        // The user backing out of the fingerprint/Face ID prompt shouldn't
        // read as an error -- only surface genuine failures.
        if (error.name !== 'NotAllowedError' && error.name !== 'AbortError') {
          toast.error(error.message || 'Could not sign in with fingerprint')
        }
        return
      }
      if (data.session) {
        try { localStorage.setItem(PASSKEY_HERE_KEY, '1') } catch { /* private window */ }
        toast.success('Welcome back!')
        // A full page load, so the server sends them on (to the welcome steps if they haven't finished joining) with no
        // flash of the page in between.
        window.location.assign(returnTarget())
      }
    } catch (e: any) {
      // signInWithPasskey() can throw instead of returning `error` for some
      // failures -- without this the button would stay stuck on "Waiting
      // for fingerprint..." forever instead of resetting.
      if (e?.name !== 'NotAllowedError' && e?.name !== 'AbortError') {
        toast.error(e?.message || 'Could not sign in with fingerprint')
      }
    } finally {
      setPasskeyLoading(false)
    }
  }

  const faceIcon = (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 16a3.5 3.5 0 0 0 5 0" />
    </svg>
  )
  const mailIcon = (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M3.5 7l8.5 6 8.5-6" /></svg>
  )
  return (
    <AuthShell centered title="Welcome back" subtitle="Log in to book your next game" club={club}
      heading={
        <div className="mt-8 md:mt-2 mb-7" data-testid="login-hero">
          <h1 className="font-black leading-[0.9] text-[56px] md:text-[60px]" style={{ border: 0, padding: 0, letterSpacing: '-0.045em', color: 'var(--text-primary)' }}>
            LET&rsquo;S<br />PLAY<span style={{ color: 'var(--lime)' }}>.</span>
          </h1>
          <p className="text-[16px] mt-4" style={{ color: 'var(--text-muted)' }}>Welcome back. Log in to book your next game.</p>
        </div>
      }
      footer={<>
        <p>New here? <Link href={`/auth/signup${signupQuery}`} style={authLink}>Create a free account</Link></p>
        <p>On a club team? <Link href="/club/login" style={authLink}>Club log in</Link></p>
      </>}>
      {link && (
        <div className="mb-4 text-left"><AuthProblem testId="link-problem" title={link === 'expired' ? 'That link has run out' : link === 'nearly' ? 'Nearly there' : 'That didn’t go through'}>
          {link === 'expired' ? 'If you already confirmed your email, just log in. If not, log in and we can send you a new link.' : link === 'nearly' ? 'If you were confirming your email, it’s confirmed. Log in to carry on.' : 'Try again, or log in with your email.'}
        </AuthProblem></div>
      )}
      {checkEmail !== null && (
        <div className="rounded-2xl p-4 mb-4 text-left" style={{ background: 'var(--bg-surface)', border: '1px solid rgba(34,176,108,.55)' }} data-testid="check-email">
          <div className="text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>✉️ Check your email</div>
          <p className="text-[13.5px] mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            We sent a link to {checkEmail ? <b style={{ color: 'var(--text-primary)' }}>{checkEmail}</b> : 'your email'}. Tap it to confirm your account, then log in here. Not there? Check your junk folder.
          </p>
        </div>
      )}
      <div className="flex flex-col gap-3">
        {passkeySupported && (
          <button type="button" onClick={handlePasskeyLogin} disabled={passkeyLoading} data-testid="passkey-login"
            className="w-full rounded-full flex items-center justify-center gap-2.5 text-[16px] font-black disabled:opacity-70"
            style={{ minHeight: 56, background: 'var(--lime)', color: '#14181d', boxShadow: '0 10px 28px rgba(212,245,60,.22)' }}>
            {faceIcon}{passkeyLoading ? 'Waiting for Face ID\u2026' : 'Continue with Face ID'}
          </button>
        )}
        <GoogleButton pill terms={!withEmail} />
      </div>

      <div className="flex items-center gap-3 my-5">
        <div className="flex-1 h-px" style={{ background: 'var(--border)' }} />
        <span className="text-[12.5px]" style={{ color: 'var(--text-subtle)' }}>or use email</span>
        <div className="flex-1 h-px" style={{ background: 'var(--border)' }} />
      </div>

      {!withEmail ? (
        <button type="button" onClick={() => setWithEmail(true)} data-testid="login-with-email"
          className="w-full rounded-full flex items-center justify-center gap-2.5 text-[16px] font-black"
          style={{ minHeight: 56, background: 'transparent', color: 'var(--text-primary)', border: '1.5px solid var(--border-strong, var(--border))' }}>
          {mailIcon}Log in with email
        </button>
      ) : (
        <form onSubmit={handleLogin} className="flex flex-col gap-3" data-testid="login-email-form">
          {unconfirmed && (
            <AuthProblem testId="not-confirmed" title="Confirm your email first">
              We sent a link to <b style={{ color: 'var(--text-primary)' }}>{email}</b>. Tap it, then log in here. Not there? Check your junk folder.
              <button type="button" onClick={resend} disabled={resending} data-testid="resend-confirm" className="flex items-center text-[14px]" style={{ ...authLink, minHeight: 40 }}>{resending ? 'Sending…' : 'Send it again ›'}</button>
            </AuthProblem>
          )}
          {problem && <AuthProblem testId="login-problem">{problem}{googleOn() && /don't match/.test(problem) ? ' Joined with Google? Use Continue with Google above.' : ''}</AuthProblem>}
          <label className="flex items-center gap-3 rounded-full px-5" style={{ minHeight: 56, background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
            <span style={{ color: 'var(--text-subtle)' }}>{mailIcon}</span>
            <input id="login-email" type="email" placeholder="Email" aria-label="Email" value={email} autoFocus={!email}
              onChange={e => setEmail(e.target.value)} required autoComplete="email" className="flex-1 min-w-0 bg-transparent outline-none text-[16px]" style={{ color: 'var(--text-primary)' }} />
          </label>
          <label className="relative flex items-center gap-3 rounded-full pl-5 pr-12" style={{ minHeight: 56, background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="var(--text-subtle)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="5" y="11" width="14" height="9" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
            <input id="login-password" type={showPassword ? 'text' : 'password'} placeholder="Password" aria-label="Password" value={password} autoFocus={!!email}
              onChange={e => setPassword(e.target.value)} required autoComplete="current-password" className="flex-1 min-w-0 bg-transparent outline-none text-[16px]" style={{ color: 'var(--text-primary)' }} />
            <EyeButton shown={showPassword} onClick={() => setShowPassword(!showPassword)} />
          </label>
          <div className="text-right -mt-1 px-2 text-[13px]">
            <Link href="/auth/forgot-password" style={authLink}>Forgot password?</Link>
          </div>
          <button type="submit" disabled={loading} className="w-full rounded-full flex items-center justify-center gap-2 text-[16px] font-black disabled:opacity-70"
            style={{ minHeight: 56, background: passkeySupported ? 'var(--brand-primary)' : 'var(--lime)', color: passkeySupported ? 'var(--brand-primary-on, #fff)' : '#14181d' }}>
            {loading ? 'Logging in\u2026' : 'Log in'}
            {!loading && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" /></svg>}
          </button>
        </form>
      )}
    </AuthShell>
  )
}
