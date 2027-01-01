import { createAdminClient } from '@/lib/supabase-admin'
import { loadGameLink } from '@/lib/game-link-server'
import { INVITE_PICTURE } from '@/lib/invite-message'
import OpenGame from './OpenGame'

export const dynamic = 'force-dynamic'

// The link in "Tell your group". WhatsApp reads this page's preview (the logo, the day and the time); a person who taps it
// is sent on to My bookings, where they pay their share or open the game chat (logging in first if they need to).
export async function generateMetadata({ params }: { params: { id: string } }) {
  const g = await loadGameLink(createAdminClient() as any, params.id)
  if (!g) return { title: 'Padel game' }
  const title = `Padel, ${g.date} at ${g.time}`
  const description = 'Tap to pay your share or chat.'
  return { title, description, openGraph: { title, description, siteName: 'PadelTech', images: [INVITE_PICTURE] }, twitter: { card: 'summary_large_image', title, description, images: [INVITE_PICTURE.url] } }
}

export default async function GameLinkPage({ params }: { params: { id: string } }) {
  const g = await loadGameLink(createAdminClient() as any, params.id)
  return <OpenGame found={!!g} />
}
