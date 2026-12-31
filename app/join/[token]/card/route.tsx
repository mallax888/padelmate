import { createAdminClient } from '@/lib/supabase-admin'
import { loadGameLink } from '@/lib/game-link-server'
import { loadInvite } from '@/lib/invites'
import { ticketPicture } from '@/lib/ticket-picture'

export const dynamic = 'force-dynamic'

// The preview picture for an invite: the same ticket as a shared game link.
export async function GET(_req: Request, { params }: { params: { token: string } }) {
  const admin = createAdminClient()
  const { record } = await loadInvite(admin, params.token)
  const g = record && await loadGameLink(admin as any, record.bookingId)
  return g ? ticketPicture(g) : new Response('Not found', { status: 404 })
}
