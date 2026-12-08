import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { ownerForClub } from '@/lib/owner-route'
import { loadStatement } from '@/lib/fee-statement-server'
import { statementCsv } from '@/lib/fee-statement'
import { getVenue } from '@/lib/venues'
import { syncClubs } from '@/lib/clubs-sync'

// The monthly fee statement as a spreadsheet file. Owners only, for their own clubs.
export async function GET(request: Request) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const u = new URL(request.url)
  const who = await ownerForClub(u.searchParams.get('venue'))
  if ('error' in who) return who.error
  const month = u.searchParams.get('month') ?? ''
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: 'Pick a month.' }, { status: 400 })
  const s = await loadStatement(createAdminClient() as any, who.slug, month)
  if (!s) return NextResponse.json({ error: 'Could not load the statement.' }, { status: 500 })
  return new NextResponse(statementCsv(s, getVenue(who.slug).name), { headers: {
    'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="padeltech-fees-${who.slug}-${month}.csv"` } })
}
