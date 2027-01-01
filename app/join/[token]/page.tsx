import { redirect } from 'next/navigation'
import { firstComeReady, spotView } from '@/lib/first-come-server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { invitePreview, inviteState, loadInvite, nextOpenSeat } from '@/lib/invites'
import { INVITE_PICTURE } from '@/lib/invite-message'
import JoinInvite from '@/components/invites/JoinInvite'

// What WhatsApp shows with the link: that it's an invite, not the app's advert.
export async function generateMetadata({ params }: { params: { token: string } }) {
  const { record } = await loadInvite(createAdminClient(), params.token)
  if (!record || record.booking.status === 'cancelled') return { title: 'Join a game' }
  const title = 'You\u2019re invited to play padel', description = 'Tap to see who\u2019s in and take a spot.'
  return { title: 'Join a game', description, openGraph: { title, description, siteName: 'PadelTech', images: [INVITE_PICTURE] }, twitter: { card: 'summary_large_image', title, description, images: [INVITE_PICTURE.url] } }
}

// Outside the (app) group on purpose. That layout sends anyone without a
// session to the login page, which is exactly wrong here: the person opening
// this link is, by definition, somebody who may not have an account yet, and
// they need to see what they've been invited to before being asked to make one.
export const dynamic = 'force-dynamic'

export default async function JoinPage({ params }: { params: { token: string } }) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  // This page is outside the (app) layout, which is what normally sends a new
  // account through onboarding first. Without the same check here, a friend who
  // had just confirmed their email could take the seat before ever choosing a
  // name or a home club, and then be bounced into onboarding from My Bookings
  // with the invite forgotten. Sent there with the invite as the destination,
  // they come straight back.
  if (session) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('onboarding_completed')
      .eq('id', session.user.id)
      .single()
    if (profile && !profile.onboarding_completed) {
      redirect(`/onboarding?next=${encodeURIComponent(`/join/${params.token}`)}`)
    }
  }

  // The admin client, because the visitor has no standing to read this booking
  // -- they are not on it yet -- and the token is the credential. What comes
  // back to the page is deliberately thin: a first name, the court, the time and
  // the share. No email, no phone number, nobody else on the booking.
  const admin = createAdminClient()
  const { record, featureMissing } = await loadInvite(admin, params.token)

  // One link for the whole group: someone already in this game sees their own spot; anyone else, if this spot has
  // gone, gets the next open spot on the same game.
  if (record && record.claimedBy && record.claimedBy !== session?.user.id) {
    const { data: mine } = session
      ? await (admin.from('booking_splits') as any).select('invite_token').eq('booking_id', record.bookingId).eq('user_id', session.user.id).neq('status', 'cancelled').limit(1)
      : { data: [] }
    if (mine?.[0]?.invite_token) redirect(`/join/${mine[0].invite_token}`)
    if (!mine?.length && inviteState(record) === 'claimed') {
      const other = await nextOpenSeat(admin, record.bookingId, record.splitId)
      if (other) redirect(`/join/${other}`)
    }
  }

  if (featureMissing) {
    return <JoinInvite token={params.token} state="unavailable" preview={null} signedIn={!!session} isOwnBooking={false} alreadyJoined={false} />
  }
  if (!record) {
    return <JoinInvite token={params.token} state="invalid" preview={null} signedIn={!!session} isOwnBooking={false} alreadyJoined={false} />
  }

  // First come, first serve (database change 079): paying takes the spot, so the page shows who's in and how many are left.
  const firstCome = !record.free && await firstComeReady(admin)
  const spots = firstCome ? await spotView(admin, record.bookingId, record.organiserName ?? 'Host', session?.user.id ?? null, Date.now()) : null

  return (
    <JoinInvite
      firstCome={firstCome}
      spots={spots}
      token={params.token}
      state={inviteState(record)}
      preview={invitePreview(record)}
      signedIn={!!session}
      isOwnBooking={!!session && record.booking.user_id === session.user.id}
      alreadyJoined={!!session && record.claimedBy === session.user.id}
      // Joined but not yet paid: the page offers to pay rather than just
      // saying "you're in", which left a friend with no way to settle up.
      unpaidSplitId={!!session && record.claimedBy === session.user.id && record.seatStatus === 'pending' ? record.splitId : null}
    />
  )
}
