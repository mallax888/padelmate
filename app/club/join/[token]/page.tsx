import Link from 'next/link'
import AuthShell, { AuthTitle } from '@/components/auth/AuthShell'
import JoinForm from '@/components/club/JoinForm'
import { createAdminClient } from '@/lib/supabase-admin'
import { lookupInvite } from '@/lib/club-server'
import { scopeLabel, scopeOf } from '@/lib/team'
import { roleLabel } from '@/lib/view-mode'

export const metadata = { title: 'Join your club' }
export const dynamic = 'force-dynamic'

const WHY: Record<string, string> = {
  used: 'This invite was already used. If that was you, log in from the club log-in page.',
  cancelled: 'This invite was cancelled. Ask the investor to send you a new one.',
  expired: 'This invite has expired. Ask the investor to send you a new one.',
  missing: 'We could not find that invite. Check the link in your email.',
}

export default async function Page({ params }: { params: { token: string } }) {
  const { state, invite } = await lookupInvite(createAdminClient(), params.token)
  if (state !== 'ok') {
    return (
      <AuthShell forClubs title="We can't use this link" heading={<AuthTitle sub={WHY[state]}>We can&apos;t use this link</AuthTitle>}>
        <Link href="/club/login" data-testid="invite-problem" className="w-full rounded-full flex items-center justify-center text-[16px] font-black" style={{ minHeight: 56, background: 'var(--lime)', color: '#14181d' }}>Club log in</Link>
      </AuthShell>
    )
  }
  return <JoinForm token={params.token} email={invite.email} role={roleLabel(invite.role) ?? 'Team'} where={scopeLabel(scopeOf(invite)).replace(/ only$/, '')} />
}
