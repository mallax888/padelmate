'use client'
// "Continue with Google", on sign-up and log in. Shown only once Google is set up for PadelTech (NEXT_PUBLIC_GOOGLE_SIGNIN
// is "on"), so nobody meets a button that can't work yet. A first sign-in makes the account and goes through the usual
// welcome steps (name, level, home club, mobile); after that it is one tap. Wherever they were going (an invite, a
// club's booking page) is kept.
import { useEffect, useState } from 'react'
import AppleButton from '@/components/auth/AppleButton'
import { appleInApp, isNativeApp } from '@/lib/native-app'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { createClient } from '@/lib/supabase-browser'
import { safeNext } from '@/lib/return-to'

export const googleOn = () => process.env.NEXT_PUBLIC_GOOGLE_SIGNIN === 'on'

function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}

export default function GoogleButton({ terms = false, pill = false }: { terms?: boolean; pill?: boolean }) {
  const [busy, setBusy] = useState(false)
  // In the iPhone app Google won't sign people in (it refuses app web views), so Apple's sign-in takes its place.
  const [app, setApp] = useState<'web' | 'apple' | 'none'>('web')
  useEffect(() => { if (isNativeApp()) setApp(appleInApp() ? 'apple' : 'none') }, [])
  if (app === 'none') return null
  if (!googleOn() && app !== 'apple') return null
  async function go() {
    setBusy(true)
    const next = safeNext(new URLSearchParams(window.location.search).get('next'))
    const { error } = await createClient().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ''}` },
    })
    if (error) { toast.error('Could not open Google. Please try again, or use your email.'); setBusy(false) }
  }
  return (
    <div data-testid="google-signin">
      {app === 'apple' ? <AppleButton pill={pill} /> : <button type="button" onClick={go} disabled={busy} data-testid="google-button"
        className={`w-full flex items-center justify-center gap-2.5 ${pill ? 'rounded-full text-[16px] font-black' : 'rounded-2xl text-[15px] font-extrabold'} disabled:opacity-60`}
        style={{ minHeight: pill ? 56 : 52, background: '#ffffff', color: '#1f1f1f', border: '1px solid rgba(15,21,28,.18)' }}>
        <GoogleMark />{busy ? 'Opening Google…' : 'Continue with Google'}
      </button>}
      {terms && (
        <p className="text-[11.5px] text-center mt-2" style={{ color: 'var(--text-subtle)' }}>
          By continuing you agree to the <Link href="/terms" className="underline">terms</Link> and <Link href="/privacy" className="underline">privacy policy</Link>.
        </p>
      )}
      {!pill && (
        <div className="flex items-center gap-3 my-4">
          <div className="flex-1 h-px" style={{ background: 'var(--border)' }} />
          <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>or with your email</span>
          <div className="flex-1 h-px" style={{ background: 'var(--border)' }} />
        </div>
      )}
    </div>
  )
}
