'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import AuthShell, { AuthProblem, AuthTitle, PillField, PillSubmit } from '@/components/auth/AuthShell'
import Glyph from '@/components/ui/Glyph'
import { createClient } from '@/lib/supabase-browser'

// What a new manager or investor sees when they open their invite: their club, then a name and a password.
export default function JoinForm({ token, email, role, where }: { token: string; email: string; role: string; where: string }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(null)
    if (password.length < 8) { setError('Choose a password of at least 8 characters.'); return }
    setBusy(true)
    const res = await fetch('/api/club/accept-invite', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, password, fullName: name }) }).catch(() => null)
    const d = res ? await res.json().catch(() => ({})) : {}
    if (!res?.ok) { setError(d.error ?? 'Something went wrong. Please try again.'); setBusy(false); return }
    const { error: signInError } = await createClient().auth.signInWithPassword({ email, password })
    if (signInError) { router.push('/club/login'); return }
    router.push('/'); router.refresh()
  }

  return (
    <AuthShell forClubs title="Welcome to PadelTech" heading={<AuthTitle sub="Add your name and a password, and your club opens.">Welcome to PadelTech</AuthTitle>}>
      <div className="flex items-center gap-3 rounded-[18px] px-3.5 py-3 mb-3.5 text-white" style={{ background: 'linear-gradient(140deg,#2f6fd6,#1c418f)' }}>
        <span aria-hidden className="shrink-0 grid place-items-center rounded-[12px] text-[18px]" style={{ width: 40, height: 40, background: 'rgba(255,255,255,.15)' }}><Glyph name="house" /></span>
        <span className="min-w-0"><b className="block text-[15.5px] leading-snug" data-testid="join-where">{where}</b><span className="block text-[13px]" style={{ color: '#dbe7fb' }}>You&apos;re joining as <b data-testid="join-role">{role}</b></span></span>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <PillField fixed mark="mail" label="Email" id="join-email" type="email" value={email} autoComplete="username" />
        <PillField mark="person" label="Your name" id="join-name" value={name} onChange={setName} autoComplete="name" />
        <PillField mark="lock" label="Choose a password" id="join-pw" type="password" value={password} onChange={setPassword} autoComplete="new-password" />
        <p className="text-[12.5px] -mt-1 px-5" style={{ color: 'var(--text-muted)' }}>At least 8 characters. Tap the eye to check it.</p>
        {error && <AuthProblem testId="join-error">{error}</AuthProblem>}
        <PillSubmit busy={busy} busyText="Opening your club…">Open my club</PillSubmit>
      </form>
    </AuthShell>
  )
}
