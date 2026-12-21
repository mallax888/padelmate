import { createAdminClient } from '@/lib/supabase-admin'
import { cleanCode } from '@/lib/americano-live'
import { findByScreenCode } from '@/lib/screen-code-server'
import { htmlResponse, tvCodePage } from '@/lib/tv-html'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store' // always the latest scores and tournaments, never a stored copy
export const revalidate = 0

// Type this address into the TV's browser, then the 6-character code from the organiser's phone. Plain HTML,
// so it works on old smart-TV browsers.
export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get('code')
  if (raw === null) return htmlResponse(tvCodePage())
  const code = cleanCode(raw)
  if (code.length !== 6) return htmlResponse(tvCodePage('Type the 6-character code from the phone.', code))
  const id = await findByScreenCode(createAdminClient(), code)
  if (!id) return htmlResponse(tvCodePage("That code doesn't match a tournament. Check it on the phone.", code))
  return Response.redirect(new URL(`/t/${id}/tv`, request.url), 302)
}
