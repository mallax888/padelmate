import { createAdminClient } from '@/lib/supabase-admin'
import { clubTvBoard, knownClub } from '@/lib/club-tv-server'
import { getVenue } from '@/lib/venues'
import { htmlResponse, tvNotFound, tvShell } from '@/lib/tv-html'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const revalidate = 0

// A club's TV address: put it on the club TV once and leave it. Between tournaments it shows the club screen; it
// switches to a tournament by itself and goes back afterwards. ?fragment=1 is the board alone, for the page's refresh.
export async function GET(request: Request, { params }: { params: { club: string } }) {
  const slug = decodeURIComponent(params.club).toLowerCase()
  if (!knownClub(slug)) return htmlResponse(tvNotFound(), 404)
  const url = new URL(request.url)
  const board = await clubTvBoard(createAdminClient(), slug, Date.now(), url.origin)
  if (url.searchParams.get('fragment') === '1') return htmlResponse(board)
  return htmlResponse(tvShell(`${getVenue(slug).name} · Club TV`, board, `/c/${slug}`, 15))
}
