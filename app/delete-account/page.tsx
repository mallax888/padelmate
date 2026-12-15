import Link from 'next/link'
import { LegalPage, H2, P, UL, B } from '@/components/legal/LegalPage'
import { createServerClient } from '@/lib/supabase-server'
import DeleteAccountForm from '@/components/legal/DeleteAccountForm'

export const metadata = { title: 'Delete your account' }
export const dynamic = 'force-dynamic'

// Delete my account, on the web as well as in the app (Google Play and the App Store need both). Anyone can read what
// happens; signed in, they can do it here.
export default async function DeleteAccountPage() {
  const { data: { session } } = await createServerClient().auth.getSession()
  return (
    <LegalPage title="Delete your account">
      <P>You can delete your PadelTech account at any time, here or from your profile in the app.</P>
      <H2>What happens</H2>
      <UL>
        <li><B>Removed:</B> your name, nickname, email, mobile, photo, notifications, alerts and your place on any ladder.</li>
        <li><B>Closed:</B> your login. You won&apos;t be able to sign in again with this account.</li>
        <li><B>Lost:</B> any account credit, gift card balance or membership you have left. They can&apos;t be refunded once the account is gone.</li>
        <li><B>Kept, without your name:</B> past bookings and payments (tax law needs them for 7 years) and match results other players&apos; history uses. They show as &quot;Deleted player&quot;.</li>
      </UL>
      <H2>Before you start</H2>
      <P>Cancel any upcoming games in My bookings first (the usual refund rules apply), or wait until they&apos;ve been played.</P>
      <H2>{session ? 'Delete it now' : 'Delete it'}</H2>
      {session
        ? <DeleteAccountForm />
        : <P><Link href="/auth/login?next=%2Fdelete-account" style={{ color: 'var(--brand-primary-text)', fontWeight: 800 }}>Log in</Link> and come back to this page, or open your profile in the app. Can&apos;t log in? <Link href="/contact" style={{ color: 'var(--brand-primary-text)', fontWeight: 800 }}>Contact us</Link> from the email on your account and we&apos;ll delete it for you within 30 days.</P>}
    </LegalPage>
  )
}
