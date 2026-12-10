'use client'
import GoogleButton from '@/components/auth/GoogleButton'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { Fingerprint } from 'lucide-react'
import { CHECK_EMAIL_KEY, nextQuery, returnTarget } from '@/lib/return-to'
import AuthShell, { AuthCard, EyeButton, authLink, useArrivingClub } from '@/components/auth/AuthShell'

export default function LoginPage() {
  const supabase = createClient()
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [passkeyLoading, setPasskeyLoading] = useState(false)
  // Read after mount: the server render has no window, so deciding this while rendering
  // shows the fingerprint button in the browser but not in the server's HTML (a hydration mismatch).
  const [passkeySupported, setPasskeySupported] = useState(false)
  useEffect(() => { setPasskeySupported(!!window.PublicKeyCredential) }, [])
  // Carried onto the sign-up link so someone who came here from an invite
  // doesn't lose it by choosing to make an account instead. Read after mount:
  // the server render has no window, and a link whose href differs between
  // server and browser is a hydration warning.
  const club = useArrivingClub()
  const [signupQuery, setSignupQuery] = useState('')
  useEffect(() => { setSignupQuery(nextQuery()) }, [])
  // Just signed up: say where the confirmation email went, and fill in the address.
  const [checkEmail, setCheckEmail] = useState<string | null>(null)
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('check') !== 'email') return
    let sent = ''
    try { sent = sessionStorage.getItem(CHECK_EMAIL_KEY) ?? '' } catch { /* private window */ }
    setCheckEmail(sent)
    if (sent) setEmail(sent)
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      toast.error(error.message)
    } else {
      // Someone who has only just signed up (and confirmed their email) is new here, not back.
      let firstTime = false
      try { firstTime = !!sessionStorage.getItem(CHECK_EMAIL_KEY); sessionStorage.removeItem(CHECK_EMAIL_KEY) } catch { /* private window */ }
      toast.success(firstTime ? 'Welcome to PadelTech!' : 'Welcome back!')
      router.replace(returnTarget())
      router.refresh()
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
        toast.success('Welcome back!')
        router.replace(returnTarget())
        router.refresh()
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

  return (
    <AuthShell centered title="Welcome back" subtitle="Log in to book your next game" club={club}
      footer={<>
        <p>New to PadelTech? <Link href={`/auth/signup${signupQuery}`} style={authLink}>Create a free account</Link></p>
        <p>On a club team? <Link href="/club/login" style={authLink}>Club log in</Link></p>
      </>}>
      {checkEmail !== null && (
        <div className="rounded-2xl p-4 mb-3 text-left" style={{ background: 'var(--bg-surface)', border: '1px solid rgba(34,176,108,.55)' }} data-testid="check-email">
          <div className="text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>✉️ Check your email</div>
          <p className="text-[13.5px] mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            We sent a link to {checkEmail ? <b style={{ color: 'var(--text-primary)' }}>{checkEmail}</b> : 'your email'}. Tap it to confirm your account, then log in here. Not there? Check your junk folder.
          </p>
        </div>
      )}
      <AuthCard>
        <GoogleButton terms />
        <form onSubmit={handleLogin}>
          <label className="auth-label" htmlFor="login-email">Email</label>
          <input id="login-email" type="email" className="auth-input" placeholder="you@example.com" value={email}
            onChange={e => setEmail(e.target.value)} required autoComplete="email" />
          <label className="auth-label mt-3.5" htmlFor="login-password">Password</label>
          <div className="relative">
            <input id="login-password" type={showPassword ? 'text' : 'password'} className="auth-input" placeholder="Your password" value={password}
              onChange={e => setPassword(e.target.value)} required autoComplete="current-password" style={{ paddingRight: '2.75rem' }} />
            <EyeButton shown={showPassword} onClick={() => setShowPassword(!showPassword)} />
          </div>
          <div className="text-right mt-2 text-[12.5px]">
            <Link href="/auth/forgot-password" style={authLink}>Forgot password?</Link>
          </div>
          <button type="submit" className="btn-main btn-main-lime mt-3.5" style={{ borderRadius: 16 }} disabled={loading}>
            {loading ? 'Logging in…' : 'Log in'}
          </button>
        </form>
        {passkeySupported && (
          <>
            <div className="flex items-center gap-3 my-4">
              <div className="flex-1 h-px" style={{ background: 'var(--border)' }} />
              <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>or</span>
              <div className="flex-1 h-px" style={{ background: 'var(--border)' }} />
            </div>
            <button type="button" onClick={handlePasskeyLogin} disabled={passkeyLoading} data-testid="passkey-login"
              className="w-full py-3.5 rounded-2xl text-[14.5px] font-extrabold transition-all flex items-center justify-center gap-2"
              style={{ background: 'transparent', color: 'var(--text-primary)', border: '1px solid var(--border)' }}>
              <Fingerprint size={18} strokeWidth={2} />
              {passkeyLoading ? 'Waiting for fingerprint…' : 'Use fingerprint or face'}
            </button>
          </>
        )}
      </AuthCard>
    </AuthShell>
  )
}
