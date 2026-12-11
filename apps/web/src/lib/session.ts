import 'server-only'
import { cookies } from 'next/headers'
import { SESSION_COOKIE } from './constants'

export async function getSessionToken() {
  return (await cookies()).get(SESSION_COOKIE)?.value
}

// httpOnly: JavaScript in the browser cannot read this cookie, so a script injected into a page
// (XSS) cannot steal the login token. sameSite=lax stops other sites triggering requests with it.
export async function setSessionToken(token: string, maxAgeSeconds: number) {
  ;(await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: maxAgeSeconds,
  })
}

export async function clearSessionToken() {
  ;(await cookies()).delete(SESSION_COOKIE)
}
