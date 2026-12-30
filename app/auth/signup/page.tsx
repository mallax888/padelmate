'use client'
import GoogleButton, { googleOn } from '@/components/auth/GoogleButton'
import { appleInApp } from '@/lib/native-app'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { nextQuery, returnTarget, CHECK_EMAIL_KEY } from '@/lib/return-to'
import { mobileAnywhere } from '@/lib/phone'
import { authWords, hasAccount } from '@/lib/auth-words'
import AuthShell, { AuthProblem, EyeButton, JoiningTicket, authLink, useArrivingClub } from '@/components/auth/AuthShell'

const MIN = 8

export default function SignupPage() {
  const supabase = createClient()
  const router = useRouter()
  const club = useArrivingClub()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [mobile, setMobile] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [taken, setTaken] = useState(false) // that email already has an account
  // See the login page: read after mount so the link renders the same on the
  // server and in the browser.
  const [loginQuery, setLoginQuery] = useState('')
  useEffect(() => { setLoginQuery(nextQuery()) }, [])
  // Bring a friend (Ideas): a link from a friend carries who sent it and for which club, kept with the new account.
  const [referral, setReferral] = useState<{ ref_by: string; ref_club: string } | null>(null)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const by = q.get('ref'), at = q.get('club')
    if (by && at && /^[0-9a-f-]{36}$/i.test(by) && /^[a-z0-9-]{3,60}$/.test(at)) setReferral({ ref_by: by, ref_club: at })
  }, [])
  const longEnough = password.length >= MIN
  // Like Log in: Google first, the email form behind "Sign up with email". The form opens straight away when Google
  // isn't switched on (nothing else to tap), or when the link asks for it (?with=email).
  const [withEmail, setWithEmail] = useState(false)
  useEffect(() => { if ((!googleOn() && !appleInApp()) || new URLSearchParams(window.location.search).get('with') === 'email') setWithEmail(true) }, [])

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault()
    // The mobile is part of joining (how the club and friends reach them about a game), typed the way they write it at home.
    const phone = mobileAnywhere(mobile)
    if (!phone) { toast.error("That doesn't look like a mobile number. Try it like 021 123 4567."); return }
    setLoading(true); setTaken(false)
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName, phone, ...(referral ?? {}) },
        // emailRedirectTo is set via Supabase dashboard
      },
    })
    // With email confirmation on, an email that already has an account isn't an error: it comes back with no way to log in
    // attached, and no email is ever sent. Say so, rather than sending them to wait for one.
    if (hasAccount(error) || (!error && data.user && !data.session && data.user.identities?.length === 0)) {
      setTaken(true)
    } else if (error) {
      toast.error(authWords(error))
    } else if (data.session) {
      // Email confirmation is off: they are already signed in. A new account sets up first (name, level, club, mobile),
      // with where they were going attached, so they land back on it (the time they tapped on a club's page).
      router.push(`/onboarding?next=${encodeURIComponent(returnTarget())}`)
      router.refresh()
    } else {
      // On to login with the destination still attached (an invited friend confirms their email, signs in and lands
      // back on the invite), and a card there that says to check their email, which stays until they log in.
      try { sessionStorage.setItem(CHECK_EMAIL_KEY, email) } catch { /* private window */ }
      const q = nextQuery()
      router.push(`/auth/login${q}${q ? '&' : '?'}check=email`)
    }
    setLoading(false)
  }

  const pill = 'flex items-center gap-3 rounded-full px-5'
  const pillStyle = { minHeight: 56, background: 'var(--bg-surface)', border: '1px solid var(--border)' }
  const box = 'flex-1 min-w-0 bg-transparent outline-none text-[16px]'
  const mailIcon = <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M3.5 7l8.5 6 8.5-6" /></svg>
  const terms = (
    <p className="text-[11.5px] text-center mt-2.5" style={{ color: 'var(--text-subtle)' }}>
      By signing up you agree to the <Link href="/terms" className="underline">terms</Link> and <Link href="/privacy" className="underline">privacy policy</Link>.
    </p>
  )
  return (
    <AuthShell centered title="Create your free account" subtitle="30 seconds, then you're booking." club={club}
      heading={
        <div className="mt-8 md:mt-2 mb-6" data-testid="signup-hero">
          <h1 className="page-title" style={{ fontSize: 'clamp(34px, 10vw, 46px)' }}>Join the club</h1>
          <p className="text-[16px]" style={{ color: 'var(--text-muted)' }}>Free for players. 30 seconds, then you&apos;re booking.</p>
        </div>
      }
      footer={<>
        <p>Already playing? <Link href={`/auth/login${loginQuery}`} style={authLink}>Log in</Link></p>
        <p>Running a club? <Link href="/club" style={authLink}>Start your club</Link></p>
      </>}>
      {club && <JoiningTicket club={club} />}
      <GoogleButton pill terms={!withEmail} />
      {(googleOn() || appleInApp()) && (
        <div className="flex items-center gap-3 my-5">
          <div className="flex-1 h-px" style={{ background: 'var(--border)' }} />
          <span className="text-[12.5px]" style={{ color: 'var(--text-subtle)' }}>or use email</span>
          <div className="flex-1 h-px" style={{ background: 'var(--border)' }} />
        </div>
      )}
      {!withEmail ? (
        <button type="button" onClick={() => setWithEmail(true)} data-testid="signup-with-email"
          className="w-full rounded-full flex items-center justify-center gap-2.5 text-[16px] font-black"
          style={{ minHeight: 56, background: 'transparent', color: 'var(--text-primary)', border: '1.5px solid var(--border-strong, var(--border))' }}>
          {mailIcon}Sign up with email
        </button>
      ) : (
        <form onSubmit={handleSignup} className="flex flex-col gap-2.5" data-testid="signup-email-form">
          {taken && (
            <AuthProblem title="You already have an account" testId="signup-taken">
              {email} is already on PadelTech.
              <span className="flex gap-5 flex-wrap">
                <Link href={`/auth/login${loginQuery}${loginQuery ? '&' : '?'}with=email`} className="flex items-center text-[14px]" style={{ ...authLink, minHeight: 40 }}>Log in ›</Link>
                <Link href="/auth/forgot-password" className="flex items-center text-[14px]" style={{ ...authLink, minHeight: 40 }}>Forgot password?</Link>
              </span>
            </AuthProblem>
          )}
          <label className={pill} style={pillStyle}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-subtle)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
            <input id="signup-name" type="text" placeholder="Your name" aria-label="Your name" value={fullName} autoFocus={googleOn()}
              onChange={e => setFullName(e.target.value)} required autoComplete="name" className={box} style={{ color: 'var(--text-primary)' }} />
          </label>
          <label className={pill} style={pillStyle}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-subtle)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M3.5 7l8.5 6 8.5-6" /></svg>
            <input id="signup-email" type="email" placeholder="Email" aria-label="Email" value={email}
              onChange={e => setEmail(e.target.value)} required autoComplete="email" className={box} style={{ color: 'var(--text-primary)' }} />
          </label>
          <label className={pill} style={pillStyle}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-subtle)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18h2" /></svg>
            <input id="signup-mobile" type="tel" inputMode="tel" placeholder="Mobile, like 021 123 4567" aria-label="Mobile" value={mobile}
              onChange={e => setMobile(e.target.value)} required autoComplete="tel" data-testid="signup-mobile" className={box} style={{ color: 'var(--text-primary)' }} />
          </label>
          <label className={`relative ${pill} pr-12`} style={pillStyle}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-subtle)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="5" y="11" width="14" height="9" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
            <input id="signup-password" type={showPassword ? 'text' : 'password'} placeholder="Password" aria-label="Password" value={password}
              onChange={e => setPassword(e.target.value)} required minLength={MIN} autoComplete="new-password" className={box} style={{ color: 'var(--text-primary)' }} />
            <EyeButton shown={showPassword} onClick={() => setShowPassword(!showPassword)} />
          </label>
          <div className="flex items-center gap-1.5 ml-4 text-[12px]" data-testid="password-rule" data-ok={longEnough ? 'yes' : 'no'}
            style={{ color: longEnough ? 'var(--go-text)' : 'var(--text-subtle)' }}>
            <span className="inline-flex items-center justify-center rounded-full text-[10px] font-black"
              style={{ width: 16, height: 16, background: longEnough ? 'rgba(31,154,95,.28)' : 'var(--bg-raised)' }} aria-hidden>{longEnough ? '✓' : ''}</span>
            {MIN}+ characters
          </div>
          <button type="submit" disabled={loading} className="w-full rounded-full flex items-center justify-center gap-2 text-[16px] font-black mt-1 disabled:opacity-70"
            style={{ minHeight: 56, background: 'var(--lime)', color: '#14181d', boxShadow: '0 10px 26px rgba(212,245,60,.22)' }}>
            {loading ? 'Creating account\u2026' : 'Create account'}
            {!loading && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" /></svg>}
          </button>
          {terms}
        </form>
      )}
    </AuthShell>
  )
}
