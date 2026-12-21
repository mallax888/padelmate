import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { cleanCode } from '@/lib/americano-live'
import { findByScreenCode } from '@/lib/screen-code-server'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

// The short code typed on a TV: which tournament's live screen to open. Hands back nothing but the id.
export async function GET(request: Request) {
  const code = cleanCode(new URL(request.url).searchParams.get('code') ?? '')
  if (code.length !== 6) return NextResponse.json({ error: 'Type the 6-character code from the phone.' }, { status: 400 })
  const id = await findByScreenCode(createAdminClient(), code)
  if (!id) return NextResponse.json({ error: "That code doesn't match a tournament. Check it on the phone." }, { status: 404 })
  return NextResponse.json({ id })
}
