import { SignJWT } from 'jose'
import { describe, expect, it } from 'vitest'
import { createTokenService } from './tokens.js'

const SECRET = 'a-test-secret-that-is-at-least-32-characters-long'
const claims = {
  userId: '0199a000-0000-7000-8000-000000000001',
  organizationId: '0199a000-0000-7000-8000-000000000002',
  role: 'ADMIN' as const,
}

describe('token service', () => {
  it('round-trips the claims', async () => {
    const tokens = createTokenService(SECRET, 60)
    expect(await tokens.verify(await tokens.sign(claims))).toEqual({ ...claims, issuedAt: expect.any(Number) })
  })

  it('reports how long a token lives', () => {
    expect(createTokenService(SECRET, 30).expiresInSeconds).toBe(1800)
  })

  it('rejects a token signed with a different secret', async () => {
    const token = await createTokenService('another-secret-that-is-also-32-chars-long!', 60).sign(claims)
    await expect(createTokenService(SECRET, 60).verify(token)).rejects.toMatchObject({ status: 401 })
  })

  it('rejects a tampered token', async () => {
    const tokens = createTokenService(SECRET, 60)
    const token = await tokens.sign(claims)
    const tampered = token.slice(0, -4) + (token.endsWith('AAAA') ? 'BBBB' : 'AAAA')
    await expect(tokens.verify(tampered)).rejects.toMatchObject({ status: 401 })
  })

  it('rejects an expired token', async () => {
    const key = new TextEncoder().encode(SECRET)
    const expired = await new SignJWT({ org: claims.organizationId, role: claims.role })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(claims.userId)
      .setIssuer('payroll-platform')
      .setAudience('payroll-platform-api')
      .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
      .sign(key)
    await expect(createTokenService(SECRET, 60).verify(expired)).rejects.toMatchObject({ status: 401 })
  })

  it('rejects a token with an unknown role', async () => {
    const key = new TextEncoder().encode(SECRET)
    const bad = await new SignJWT({ org: claims.organizationId, role: 'SUPERUSER' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(claims.userId)
      .setIssuer('payroll-platform')
      .setAudience('payroll-platform-api')
      .setExpirationTime('1h')
      .sign(key)
    await expect(createTokenService(SECRET, 60).verify(bad)).rejects.toMatchObject({ status: 401 })
  })

  it('rejects garbage', async () => {
    await expect(createTokenService(SECRET, 60).verify('not.a.token')).rejects.toMatchObject({ status: 401 })
  })
})
