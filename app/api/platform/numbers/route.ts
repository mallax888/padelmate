import { NextResponse } from 'next/server'
import { loadTeamCaller } from '@/lib/team-server'
import { isPlatformAdmin } from '@/lib/club-access'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadPlatformNumbers } from '@/lib/platform-numbers-server'
import { platformCsv, type PlatformPeriod } from '@/lib/platform-numbers'

// PadelTech's own numbers as a spreadsheet for investors. Platform admins only.
export async function GET(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (!isPlatformAdmin(caller)) return NextResponse.json({ error: 'Only the platform admin can see PadelTech numbers.' }, { status: 403 })
  const p = new URL(request.url).searchParams.get('p')
  const period: PlatformPeriod = p === 'last' || p === '12m' ? p : 'month'
  const n = await loadPlatformNumbers(createAdminClient() as any, period, Date.now())
  const name = `padeltech-numbers-${period === '12m' ? '12-months' : n.label.toLowerCase().replace(/\s+/g, '-')}.csv`
  return new NextResponse(platformCsv(n), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"` } })
}
