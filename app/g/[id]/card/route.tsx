import { createAdminClient } from '@/lib/supabase-admin'
import { loadGameLink } from '@/lib/game-link-server'
import { ticketPicture } from '@/lib/ticket-picture'

export const dynamic = 'force-dynamic'

// The preview picture for a shared game link.
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const g = await loadGameLink(createAdminClient() as any, params.id)
  return g ? ticketPicture(g) : new Response('Not found', { status: 404 })
}
