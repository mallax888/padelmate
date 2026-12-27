import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { VENUES, getVenue } from '@/lib/venues'
import { moneyLevel } from '@/lib/view-mode'
import { currentMode } from '@/lib/view-mode-server'
import { NUMBERS_PERIODS, numbersCsv, type NumbersPeriod } from '@/lib/numbers'
import { loadNumbers } from '@/lib/numbers-server'

// The investor numbers for one club and period: JSON, or a spreadsheet (format=csv). Owners and investors only.
export async function GET(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (moneyLevel(caller.role, currentMode(caller.role), caller.seesMoney) !== 'full') return NextResponse.json({ error: 'Only the investor sees the numbers.' }, { status: 403 })
  const url = new URL(request.url)
  const slug = url.searchParams.get('venue') ?? ''
  if (!VENUES.some(v => v.slug === slug)) return NextResponse.json({ error: 'Unknown club.' }, { status: 400 })
  if (!covers(caller.reach, { kind: 'club', venueSlug: slug })) return NextResponse.json({ error: 'That club is outside your reach.' }, { status: 403 })
  const p = url.searchParams.get('p')
  const period: NumbersPeriod = NUMBERS_PERIODS.some(x => x.key === p) ? (p as NumbersPeriod) : 'month'
  const { numbers } = await loadNumbers(createAdminClient() as any, slug, period, Date.now())
  if (url.searchParams.get('format') === 'csv') {
    return new Response(numbersCsv(numbers, getVenue(slug).name), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="numbers-${slug}-${numbers.span.from}-${numbers.span.to}.csv"` } })
  }
  return NextResponse.json(numbers)
}
