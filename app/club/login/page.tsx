'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase-browser'
import ClubShell, { clubCard } from '@/components/club/ClubShell'

// The club-side log in. Only club accounts (owner, front desk) get through: a player who
// lands here is signed straight back out and pointed at the player log in.
export default function ClubLogin() {
  const supabase = createClient()
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [wrongDoor, setWrongDoor] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null); setWrongDoor(false)
    const { data, error: err } = await supabase.auth.signInWithPassword({ email, password })
    if (err || !data?.user) { setError(err?.message ?? 'Could not sign in.'); setBusy(false); return }
    const { data: p } = await supabase.from('profiles').select('role').eq('id', data.user.id).single()
    if (!p || !['staff', 'admin'].includes((p as any).role)) {
      await supabase.auth.signOut(); setWrongDoor(true); setBusy(false); return
    }
    router.push('/'); router.refresh()
  }

  return (
    <ClubShell>
      <div className="rounded-2xl p-6" style={clubCard}>
        <h1 className="text-[23px] font-bold leading-tight mb-1" style={{ color: 'var(--text-primary)' }}>Club log in</h1>
        <p className="text-sm mb-5" style={{ color: 'var(--text-muted)' }}>For club investors and managers.</p>
        <form onSubmit={submit} className="space-y-4">
          <div><label className="label" htmlFor="club-email">Email address</label><input id="club-email" type="email" className="input" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" /></div>
          <div><label className="label" htmlFor="club-password">Password</label><input id="club-password" type="password" className="input" value={password} onChange={e => setPassword(e.target.value)} required autoComplete="current-password" /></div>
          {error && <p role="alert" className="text-sm" style={{ color: 'var(--brand-crimson)' }}>{error}</p>}
          {wrongDoor && (
            <p role="alert" className="text-sm" style={{ color: 'var(--brand-crimson)' }} data-testid="wrong-door">
              That is a player account, so it cannot open the club dashboard. Players log in <Link href="/auth/login" className="font-semibold underline">here</Link>.
            </p>
          )}
          <button type="submit" disabled={busy} className="btn-main">{busy ? 'Signing in…' : 'Log in'}</button>
        </form>
      </div>
      <div className="note-under text-center space-y-1">
        <p><Link href="/auth/forgot-password" className="font-semibold" style={{ color: 'var(--brand-primary-text)' }}>Forgot your password?</Link></p>
      </div>
      {/* Starting a club is the most important thing here for a new owner: a blue card with a lime button, as on the front page. */}
      <Link href="/club" data-testid="start-club-card" className="mt-5 flex items-center gap-3 rounded-[20px] p-4"
        style={{ background: 'linear-gradient(160deg,#2c5fc4,#1d3f8d)', color: '#fff', boxShadow: '0 18px 40px -22px rgba(29,63,141,.8)' }}>
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-extrabold">Club not on PadelTech yet?</span>
          <span className="block text-[14px] mt-0.5" style={{ color: 'rgba(255,255,255,.85)' }}>No monthly fee. Set up in about 5 minutes.</span>
        </span>
        <span className="shrink-0 rounded-[14px] px-4 py-3 text-[14px] font-black" style={{ background: '#d4f53c', color: '#17240a' }}>Start your club →</span>
      </Link>
    </ClubShell>
  )
}
