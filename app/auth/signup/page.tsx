'use client'
import GoogleButton from '@/components/auth/GoogleButton'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { nextQuery, returnTarget, CHECK_EMAIL_KEY } from '@/lib/return-to'
import { normalizeMobile } from '@/lib/phone'
import AuthShell, { AuthCard, EyeButton, JoiningTicket, authLink, useArrivingClub } from '@/components/auth/AuthShell'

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

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault()
    // The mobile is part of joining (how the club and friends reach them about a game). New Zealand form unless they
    // type the country code; the welcome steps check it again against their home club's country.
    const phone = normalizeMobile(mobile)
    if (!phone) { toast.error("That doesn't look like a mobile number. Try it like 021 123 4567."); return }
    setLoading(true)
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName, phone, ...(referral ?? {}) },
        // emailRedirectTo is set via Supabase dashboard
      },
    })
    if (error) {
      toast.error(error.message)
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

  return (
    <AuthShell title="Create your free account" subtitle="30 seconds, then you're booking." club={club}
      footer={<>
        <p>Already have an account? <Link href={`/auth/login${loginQuery}`} style={authLink}>Log in</Link></p>
        <p>Running a club? <Link href="/club" style={authLink}>Start your club</Link></p>
        <p className="text-[12px] leading-snug mt-1" style={{ color: 'var(--text-subtle)' }}>
          By signing up you agree to the <Link href="/terms" className="underline">terms</Link> and <Link href="/privacy" className="underline">privacy policy</Link>.
        </p>
      </>}>
      {club && <JoiningTicket club={club} />}
      <AuthCard>
        <GoogleButton />
        <form onSubmit={handleSignup}>
          <label className="auth-label" htmlFor="signup-name">Your name</label>
          <input id="signup-name" type="text" className="auth-input" placeholder="Alex Chen" value={fullName}
            onChange={e => setFullName(e.target.value)} required autoComplete="name" />
          <label className="auth-label mt-3.5" htmlFor="signup-email">Email</label>
          <input id="signup-email" type="email" className="auth-input" placeholder="you@example.com" value={email}
            onChange={e => setEmail(e.target.value)} required autoComplete="email" />
          <label className="auth-label mt-3.5" htmlFor="signup-mobile">Mobile</label>
          <input id="signup-mobile" type="tel" inputMode="tel" className="auth-input" placeholder="021 123 4567" value={mobile}
            onChange={e => setMobile(e.target.value)} required autoComplete="tel" data-testid="signup-mobile" />
          <label className="auth-label mt-3.5" htmlFor="signup-password">Password</label>
          <div className="relative">
            <input id="signup-password" type={showPassword ? 'text' : 'password'} className="auth-input" placeholder={`At least ${MIN} characters`} value={password}
              onChange={e => setPassword(e.target.value)} required minLength={MIN} autoComplete="new-password" style={{ paddingRight: '2.75rem' }} />
            <EyeButton shown={showPassword} onClick={() => setShowPassword(!showPassword)} />
          </div>
          <div className="flex items-center gap-1.5 mt-2 ml-0.5 text-[12px]" data-testid="password-rule" data-ok={longEnough ? 'yes' : 'no'}
            style={{ color: longEnough ? 'var(--go-text)' : 'var(--text-subtle)' }}>
            <span className="inline-flex items-center justify-center rounded-full text-[10px] font-black"
              style={{ width: 16, height: 16, background: longEnough ? 'rgba(31,154,95,.28)' : 'var(--bg-raised)' }} aria-hidden>{longEnough ? '✓' : ''}</span>
            {MIN}+ characters
          </div>
          <button type="submit" className="btn-main btn-main-lime mt-4" style={{ borderRadius: 16 }} disabled={loading}>
            {loading ? 'Creating account…' : 'Create account'}
          </button>
        </form>
      </AuthCard>
      <div className="flex flex-wrap justify-center gap-2 mt-4 md:hidden">
        {['📅 Book in 30 seconds', '💸 Split the bill', '🏆 Track matches'].map(t => (
          <span key={t} className="text-[12px] font-extrabold rounded-full px-3 py-1" style={{ background: 'var(--bg-raised)', color: 'var(--text-primary)' }}>{t}</span>
        ))}
      </div>
    </AuthShell>
  )
}
