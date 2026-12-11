import { SignJWT, jwtVerify } from 'jose'
import { z } from 'zod'
import { USER_ROLES, type UserRole } from '@payroll/contracts'
import { unauthorized } from '../errors/app-error.js'

const ISSUER = 'payroll-platform'
const AUDIENCE = 'payroll-platform-api'

const claimsSchema = z.object({
  sub: z.uuid(),
  org: z.uuid(),
  role: z.enum(USER_ROLES),
  iat: z.number(), // when the token was issued, in seconds since epoch
})

export interface TokenClaims {
  userId: string
  organizationId: string
  role: UserRole
  issuedAt: number // seconds since 1970, as written into the token
}

// What you give sign(): the issue time is added by the signer itself
export type TokenSubject = Omit<TokenClaims, 'issuedAt'>

export interface TokenService {
  expiresInSeconds: number
  sign(subject: TokenSubject): Promise<string>
  verify(token: string): Promise<TokenClaims>
}

export function createTokenService(secret: string, expiresInMinutes: number): TokenService {
  const key = new TextEncoder().encode(secret)
  const expiresInSeconds = expiresInMinutes * 60

  return {
    expiresInSeconds,

    sign: ({ userId, organizationId, role }) =>
      new SignJWT({ org: organizationId, role })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(userId)
        .setIssuer(ISSUER)
        .setAudience(AUDIENCE)
        .setIssuedAt()
        .setExpirationTime(`${expiresInSeconds}s`)
        .sign(key),

    async verify(token) {
      try {
        const { payload } = await jwtVerify(token, key, {
          issuer: ISSUER,
          audience: AUDIENCE,
          algorithms: ['HS256'], // never accept the algorithm the token itself asks for
        })
        const claims = claimsSchema.parse(payload)
        return { userId: claims.sub, organizationId: claims.org, role: claims.role, issuedAt: claims.iat }
      } catch {
        throw unauthorized('Invalid or expired token')
      }
    },
  }
}
