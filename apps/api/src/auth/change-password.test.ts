import { SignJWT } from 'jose'
import request from 'supertest'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { UserRecord } from './auth.repository.js'
import { hashPassword } from './password.js'
import { ORG_A, SECRET, createHarness, makeUser } from '../test/harness.js'

const OLD = 'old-password-123456'
const NEW = 'a-brand-new-password'
let hash: string
beforeAll(async () => {
  hash = await hashPassword(OLD)
})

let user: UserRecord
let h: ReturnType<typeof createHarness>
beforeEach(() => {
  user = makeUser(ORG_A, 'HR_OFFICER', 'hr@a.example', hash)
  h = createHarness([user])
})

const change = async (body: object, headers?: Record<string, string>) =>
  request(h.app).post('/auth/change-password').set(headers ?? { Authorization: await h.bearer(user) }).send(body)
const login = (password: string) => request(h.app).post('/auth/login').send({ email: 'hr@a.example', password })

// A token the way it would have looked an hour ago, before any password change
const oldToken = () =>
  new SignJWT({ org: user.organizationId, role: user.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuer('payroll-platform')
    .setAudience('payroll-platform-api')
    .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
    .setExpirationTime(Math.floor(Date.now() / 1000) + 3600)
    .sign(new TextEncoder().encode(SECRET))

describe('POST /auth/change-password', () => {
  it('changes the password: the old one stops working and the new one works', async () => {
    const res = await change({ currentPassword: OLD, newPassword: NEW })
    expect(res.status).toBe(200)
    expect(res.body.user).toMatchObject({ email: 'hr@a.example', role: 'HR_OFFICER' })
    expect(res.body.accessToken).toBeTruthy()

    expect((await login(OLD)).status).toBe(401)
    expect((await login(NEW)).status).toBe(200)
  })

  it('stores a hash of the new password, never the password itself', async () => {
    await change({ currentPassword: OLD, newPassword: NEW })
    expect(user.passwordHash).not.toContain(NEW)
    expect(user.passwordHash.startsWith('$2')).toBe(true)
    expect(user.passwordChangedAt).toBeInstanceOf(Date)
  })

  it('gives back a fresh login so the user stays signed in', async () => {
    const res = await change({ currentPassword: OLD, newPassword: NEW })
    const me = await request(h.app).get('/auth/me').set('Authorization', `Bearer ${res.body.accessToken}`)
    expect(me.status).toBe(200)
  })

  it('ends logins that started before the change', async () => {
    const before = await oldToken()
    expect((await request(h.app).get('/auth/me').set('Authorization', `Bearer ${before}`)).status).toBe(200)

    await change({ currentPassword: OLD, newPassword: NEW })
    expect((await request(h.app).get('/auth/me').set('Authorization', `Bearer ${before}`)).status).toBe(401)
  })

  it('rejects a wrong current password as a field error, and changes nothing', async () => {
    const res = await change({ currentPassword: 'not-my-password', newPassword: NEW })
    expect(res.status).toBe(400)
    expect(res.body.error.details).toEqual([{ path: 'currentPassword', message: 'Current password is incorrect' }])
    expect((await login(OLD)).status).toBe(200)
    expect(user.passwordChangedAt).toBeNull()
    expect(h.auditRows.filter((r) => r.action === 'auth.password_changed')).toHaveLength(0)
  })

  it('rejects a weak, too long, or unchanged new password', async () => {
    for (const newPassword of ['short', 'a'.repeat(80), OLD]) {
      const res = await change({ currentPassword: OLD, newPassword })
      expect(res.status).toBe(400)
      expect(res.body.error.details[0].path).toBe('newPassword')
    }
    expect((await login(OLD)).status).toBe(200)
  })

  it('needs both fields', async () => {
    const res = await change({})
    expect(res.status).toBe(400)
    expect(res.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual(['currentPassword', 'newPassword'])
  })

  it('needs a login, and a deactivated user cannot use an old one', async () => {
    expect((await request(h.app).post('/auth/change-password').send({ currentPassword: OLD, newPassword: NEW })).status).toBe(401)
    const auth = { Authorization: await h.bearer(user) }
    user.isActive = false
    expect((await change({ currentPassword: OLD, newPassword: NEW }, auth)).status).toBe(401)
  })

  it('writes one audit entry that mentions who and when but no password or hash', async () => {
    await change({ currentPassword: OLD, newPassword: NEW })
    const rows = h.auditRows.filter((r) => r.action === 'auth.password_changed')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ actorUserId: user.id, entityType: 'User', entityId: user.id, organizationId: ORG_A })
    const log = JSON.stringify(h.auditRows)
    for (const secret of [OLD, NEW, user.passwordHash]) expect(log).not.toContain(secret)
  })
})