'use client'
import { useState, useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import toast from 'react-hot-toast'
import AuthShell, { AuthCard } from '@/components/auth/AuthShell'

export default function ResetPasswordPage() {
  const [supabase] = useState(() => createClient())
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [ready, setReady] = useState(false)
  const [linkFailed, setLinkFailed] = useState(false)
  const [failReason, setFailReason] = useState('')
  const readyRef = useRef(false)

  const markReady = () => {
    readyRef.current = true
    setReady(true)
  }

  useEffect(() => {
    // Supabase's recovery link can land here a few different ways. The
    // older implicit flow puts the session straight in the URL hash
    // (auto-detected, surfaces as a PASSWORD_RECOVERY event / an existing
    // session). The PKCE flow puts a one-time ?code= that has to be
    // exchanged via exchangeCodeForSession() -- but that exchange requires
    // a code_verifier stashed in *this* browser at request time, so it
    // fails outright if the link is opened in a different browser/device
    // than the one that requested the reset (e.g. Mail's in-app browser).
    // ?token_hash=&type=recovery (once the email template points here
    // directly instead of via Supabase's PKCE-wrapping verify redirect)
    // sidesteps that: verifyOtp checks the token itself, no local secret
    // required, so it works from any browser. Handle all three.
    const params = new URLSearchParams(window.location.search)
    const code = params.get('code')
    const tokenHash = params.get('token_hash')
    const otpType = params.get('type')

    if (tokenHash && otpType === 'recovery') {
      supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' }).then(({ data, error }) => {
        if (data.session) markReady()
        else if (error && !readyRef.current) {
          setFailReason(error.message)
          setLinkFailed(true)
        }
      })
    } else if (code) {
      supabase.auth.exchangeCodeForSession(code).then(({ data, error }) => {
        if (data.session) markReady()
        else if (error && !readyRef.current) {
          setFailReason(error.message)
          setLinkFailed(true)
        }
      })
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) markReady()
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        markReady()
      }
    })

    // Fallback for any other way this could still get stuck -- surface a
    // real error instead of hanging indefinitely.
    const timeout = setTimeout(() => {
      if (!readyRef.current) setLinkFailed(true)
    }, 8000)

    return () => {
      subscription.unsubscribe()
      clearTimeout(timeout)
    }
  }, [supabase])

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password !== confirm) {
      toast.error('Passwords do not match')
      return
    }
    if (password.length < 8) {
      toast.error('Password must be at least 8 characters')
      return
    }
    setLoading(true)
    const { error } = await supabase.auth.updateUser({ password })
    if (error) {
      toast.error(error.message)
    } else {
      toast.success('Password updated! Signing you in…')
      router.push('/')
      router.refresh()
    }
    setLoading(false)
  }

  return (
    <AuthShell title="Set a new password" subtitle="Pick something you'll remember, at least 8 characters." back={{ href: '/auth/login', label: 'Back to log in' }}>
      {linkFailed ? (
        <AuthCard>
          <div className="text-center">
            <div className="text-[18px] font-black">This link didn&apos;t work</div>
            <p className="text-[13px] mt-1 mb-4" style={{ color: 'var(--text-muted)' }}>It may have expired or already been used. Ask for a new one.</p>
            {failReason && <p className="text-[11.5px] mb-4 font-mono" style={{ color: 'var(--text-subtle)' }}>{failReason}</p>}
            <Link href="/auth/forgot-password" className="btn-main btn-main-lime" style={{ borderRadius: 16 }}>Send me a new link</Link>
          </div>
        </AuthCard>
      ) : !ready ? (
        <AuthCard><p className="text-center text-[14px]" style={{ color: 'var(--text-muted)' }}>Checking your link…</p></AuthCard>
      ) : (
        <AuthCard>
          <form onSubmit={handleUpdate}>
            <label className="auth-label" htmlFor="new-password">New password</label>
            <input id="new-password" type="password" className="auth-input" placeholder="At least 8 characters" value={password}
              onChange={e => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" />
            <label className="auth-label mt-3.5" htmlFor="confirm-password">Type it again</label>
            <input id="confirm-password" type="password" className="auth-input" placeholder="The same password" value={confirm}
              onChange={e => setConfirm(e.target.value)} required autoComplete="new-password" />
            <button type="submit" className="btn-main btn-main-lime mt-4" style={{ borderRadius: 16 }} disabled={loading}>
              {loading ? 'Saving…' : 'Save new password'}
            </button>
          </form>
        </AuthCard>
      )}
    </AuthShell>
  )
}
