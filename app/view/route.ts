import { NextResponse } from 'next/server'
import { VIEW_COOKIE } from '@/lib/view-mode'
import { safeNext } from '@/lib/return-to'

export const dynamic = 'force-dynamic'

// A link to a player page (a booking, a share to pay, Open play) opened while in Manager or Investor view: switch
// to Player view and open it, instead of stopping on Today. lib/club-guard.ts sends people here. A short-lived
// cookie lets the page say what happened ("Switched to Player view").
export async function GET(request: Request) {
  const u = new URL(request.url)
  const to = safeNext(u.searchParams.get('to')) ?? '/home'
  const res = NextResponse.redirect(new URL(to, u.origin))
  const secure = u.protocol === 'https:'
  res.cookies.set(VIEW_COOKIE, 'player', { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', secure })
  res.cookies.set('pc_switched', 'player', { path: '/', maxAge: 60, sameSite: 'lax', secure })
  return res
}
