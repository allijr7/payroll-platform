import { NextResponse } from 'next/server'
import { SESSION_COOKIE } from '../../lib/constants'

// Pages cannot delete cookies while rendering, so an expired session is sent here to be cleared
export function GET(request: Request) {
  const response = NextResponse.redirect(new URL('/login?expired=1', request.url))
  response.cookies.delete(SESSION_COOKIE)
  return response
}
