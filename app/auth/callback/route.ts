import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { INVITE_COOKIE, joinPathFor, safeNext } from '@/lib/return-to'
import { CLUB_COOKIE, bookPathForCookie } from '@/lib/club-link'

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  // A link that didn't work goes to Log in, which says what happened (and still remembers where they were going).
  const toLogin = (why: 'expired' | 'nearly' | 'again') => {
    const next = safeNext(requestUrl.searchParams.get('next'))
    return NextResponse.redirect(new URL(`/auth/login?check=${why}${next ? `&next=${encodeURIComponent(next)}` : ''}`, request.url))
  }
  if (!code && requestUrl.searchParams.get('error')) return toLogin(/expired/.test(`${requestUrl.searchParams.get('error_code')} ${requestUrl.searchParams.get('error_description')}`) ? 'expired' : 'again')

  if (code) {
    const cookieStore = cookies()
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          get(name: string) {
            return cookieStore.get(name)?.value
          },
          set(name: string, value: string, options: any) {
            cookieStore.set({ name, value, ...options })
          },
          remove(name: string, options: any) {
            cookieStore.set({ name, value: '', ...options })
          },
        },
      }
    )
    // Opened in another browser than the one they signed up in: the email is confirmed, but that browser isn't logged in.
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (error) return toLogin('nearly')
  }

  // Back to wherever they were going: an explicit ?next=, or the invite they
  // had open when they signed up (the confirmation email lands here with
  // neither a ?next= nor any memory of the page, but the cookie is still in the
  // browser), or their own home screen.
  const destination =
    safeNext(requestUrl.searchParams.get('next'))
    ?? joinPathFor(request.cookies.get(INVITE_COOKIE)?.value)
    ?? bookPathForCookie(request.cookies.get(CLUB_COOKIE)?.value)
    ?? '/' // the front door sends each person to their own home: players to Home, managers to Today
  return NextResponse.redirect(new URL(destination, request.url))
}