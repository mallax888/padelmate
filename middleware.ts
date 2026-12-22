import { NextResponse, type NextRequest } from 'next/server'

// Passes the address being opened to the pages (as x-pathname), so a signed-in page that has to send someone to
// log in can bring them back to it afterwards, and the player-side guard knows where to return. Nothing else.
export function middleware(request: NextRequest) {
  const headers = new Headers(request.headers)
  headers.set('x-pathname', request.nextUrl.pathname + request.nextUrl.search)
  return NextResponse.next({ request: { headers } })
}

export const config = { matcher: ['/((?!api/|_next/|brand/|icons/|favicon|.*\\.(?:png|jpg|jpeg|svg|webp|ico|txt|xml|json|js|css)$).*)'] }
