import { createAdminClient } from '@/lib/supabase-admin'
import { loadLive } from '@/lib/americano-live-server'
import { htmlResponse, tvBoard, tvNotFound, tvPage } from '@/lib/tv-html'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store' // always the latest scores and tournaments, never a stored copy
export const revalidate = 0

// The club TV: a tournament's live board as plain HTML (works on old smart-TV browsers). Public like the share
// link: first names, initials and scores only. ?fragment=1 is the board alone, for the page's own refresh.
export async function GET(request: Request, { params }: { params: { id: string } }) {
  const state = await loadLive(createAdminClient(), params.id, null)
  if (!state) return htmlResponse(tvNotFound(), 404)
  if (new URL(request.url).searchParams.get('fragment') === '1') return htmlResponse(tvBoard(state))
  return htmlResponse(tvPage(state))
}
