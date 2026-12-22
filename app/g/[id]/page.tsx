import { createAdminClient } from '@/lib/supabase-admin'
import { loadGameLink } from '@/lib/game-link-server'
import OpenGame from './OpenGame'

export const dynamic = 'force-dynamic'

// The link in "Tell your group". WhatsApp reads this page's preview (a picture of the ticket); a person who taps it
// is sent on to My bookings, where they pay their share or open the game chat (logging in first if they need to).
export async function generateMetadata({ params }: { params: { id: string } }) {
  const g = await loadGameLink(createAdminClient() as any, params.id)
  if (!g) return { title: 'Padel game | PadelTech' }
  const title = `Padel · ${g.court}, ${g.club}`
  const description = `${g.date}, ${g.time} to ${g.until}. Tap to pay your share or chat.`
  return { title: `${title} | PadelTech`, description, openGraph: { title, description, images: [`/g/${params.id}/card`] } }
}

export default async function GameLinkPage({ params }: { params: { id: string } }) {
  const g = await loadGameLink(createAdminClient() as any, params.id)
  return <OpenGame found={!!g} />
}
