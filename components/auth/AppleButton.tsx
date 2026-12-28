'use client'
// "Sign in with Apple", in the iPhone app only (lib/native-app.ts). Apple's own sign-in sheet, then Supabase signs the
// person in with the token Apple returns. A first sign-in makes the account and goes through the usual welcome steps.
import { useState } from 'react'
import toast from 'react-hot-toast'
import { createClient } from '@/lib/supabase-browser'
import { plugin } from '@/lib/native-app'
import { safeNext } from '@/lib/return-to'

const sha256 = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map(b => b.toString(16).padStart(2, '0')).join('')

export default function AppleButton({ pill = false }: { pill?: boolean }) {
  const [busy, setBusy] = useState(false)
  async function go() {
    const apple = plugin('SignInWithApple')
    if (!apple) { toast.error('Sign in with Apple isn’t available here. Use your email instead.'); return }
    setBusy(true)
    try {
      const nonce = crypto.randomUUID()
      const res = await apple.authorize({ clientId: 'nz.padeltech.app', redirectURI: `${window.location.origin}/auth/callback`, scopes: 'email name', nonce: await sha256(nonce) })
      const token = res?.response?.identityToken
      if (!token) throw new Error('no token')
      const { error } = await createClient().auth.signInWithIdToken({ provider: 'apple', token, nonce })
      if (error) throw error
      const next = safeNext(new URLSearchParams(window.location.search).get('next'))
      window.location.href = next ?? '/home'
    } catch (e: any) {
      // Closing Apple's sheet isn't an error worth shouting about.
      if (!/cancel|1001/i.test(String(e?.message ?? e?.code ?? ''))) toast.error('Could not sign in with Apple. Please try again, or use your email.')
      setBusy(false)
    }
  }
  return (
    <button type="button" onClick={go} disabled={busy} data-testid="apple-button"
      className={`w-full flex items-center justify-center gap-2 ${pill ? 'rounded-full text-[16px] font-black' : 'rounded-2xl text-[15px] font-extrabold'} disabled:opacity-60`}
      style={{ minHeight: pill ? 56 : 52, background: '#000000', color: '#ffffff', border: '1px solid rgba(255,255,255,.22)' }}>
      <svg width="18" height="22" viewBox="0 0 17 21" aria-hidden="true" fill="currentColor"><path d="M14.1 11.2c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.8 1.2 1.8 2.6 3.1 2.6 1.3-.1 1.7-.8 3.3-.8 1.5 0 1.9.8 3.3.8 1.4 0 2.2-1.3 3-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.4-.9-2.4-4.1zM11.6 3.6c.7-.9 1.2-2 1-3.2-1 0-2.3.7-3 1.6-.7.8-1.2 2-1.1 3.1 1.2.1 2.3-.6 3.1-1.5z" /></svg>
      {busy ? 'Opening Apple…' : 'Sign in with Apple'}
    </button>
  )
}
