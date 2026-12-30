'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import AuthShell, { AuthProblem, AuthTitle, PillField, PillSubmit, authLink } from '@/components/auth/AuthShell'
import { createClient } from '@/lib/supabase-browser'
import { authWords } from '@/lib/auth-words'

// The club-side log in, in the same frame as the players' one. Only club accounts (investor, manager) get through: a
// player who lands here is signed straight back out and pointed at the player log in.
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
    const { data, error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (err || !data?.user) {
      setError(!err ? 'Could not log in. Please try again.' : authWords(err))
      setBusy(false); return
    }
    const { data: p } = await supabase.from('profiles').select('role').eq('id', data.user.id).single()
    if (!p || !['staff', 'admin'].includes((p as any).role)) {
      await supabase.auth.signOut({ scope: 'local' }) /* only here: their own phone stays logged in */; setWrongDoor(true); setBusy(false); return
    }
    router.push('/'); router.refresh()
  }

  return (
    <AuthShell forClubs title="Club log in" heading={<AuthTitle sub="For club investors and managers.">Club log in</AuthTitle>}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        {wrongDoor && (
          <AuthProblem title="That's a player account" testId="wrong-door">
            It can&apos;t open the club side. Log in as a player, or use the email your club invited.
            <Link href="/auth/login" className="flex items-center text-[14px]" style={{ ...authLink, minHeight: 40 }}>Go to player log in ›</Link>
          </AuthProblem>
        )}
        {error && <AuthProblem testId="club-login-error">{error}</AuthProblem>}
        <PillField mark="mail" label="Email" id="club-email" type="email" value={email} onChange={setEmail} autoComplete="email" />
        <PillField mark="lock" label="Password" id="club-password" type="password" value={password} onChange={setPassword} autoComplete="current-password" />
        <div className="text-right -mt-1 px-2 text-[13px]"><Link href="/auth/forgot-password?from=club" style={authLink}>Forgot password?</Link></div>
        <PillSubmit busy={busy} busyText="Logging in…">Log in</PillSubmit>
      </form>
      <div className="note-under text-center"><p>Just here to play? <Link href="/auth/login" style={authLink}>Player log in</Link></p></div>
      <Link href="/club" data-testid="start-club-card" className="mt-5 flex items-center justify-between gap-3 rounded-[18px] px-4 py-3.5 text-white" style={{ background: 'linear-gradient(140deg,#2f6fd6,#1c418f)' }}>
        <span className="min-w-0"><b className="block text-[14.5px]">New to PadelTech?</b><span className="block text-[12.5px] mt-0.5 leading-snug" style={{ color: '#dbe7fb' }}>No monthly fee. Takes about 5 minutes.</span></span>
        <b className="shrink-0 text-[13.5px] font-black">Start your club ›</b>
      </Link>
    </AuthShell>
  )
}
