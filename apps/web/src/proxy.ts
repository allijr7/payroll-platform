import { NextResponse, type NextRequest } from 'next/server'
import { SESSION_COOKIE } from './lib/constants'

const PUBLIC_PATHS = ['/login', '/session-expired']

// A quick first gate: no session cookie means no page. This only checks that a cookie EXISTS.
// The layout asks the API who the user really is, and the API checks every request again.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const hasSession = request.cookies.has(SESSION_COOKIE)
  const isPublic = PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))

  if (!hasSession && !isPublic) return NextResponse.redirect(new URL('/login', request.url))
  if (hasSession && pathname === '/login') return NextResponse.redirect(new URL('/', request.url))
  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
}
