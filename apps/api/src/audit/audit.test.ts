import request from 'supertest'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { UserRecord } from '../auth/auth.repository.js'
import { hashPassword } from '../auth/password.js'
import { ORG_A, ORG_B, createHarness, makeUser } from '../test/harness.js'

const PASSWORD = 'correct-horse-battery'
let hash: string
beforeAll(async () => {
  hash = await hashPassword(PASSWORD)
})

let admin: UserRecord, payroll: UserRecord, adminB: UserRecord
let h: ReturnType<typeof createHarness>

beforeEach(() => {
  admin = makeUser(ORG_A, 'ADMIN', 'admin@a.example', hash)
  payroll = makeUser(ORG_A, 'PAYROLL_OFFICER', 'payroll@a.example', hash)
  adminB = makeUser(ORG_B, 'ADMIN', 'admin@b.example', hash)
  h = createHarness([admin, payroll, adminB])
})

describe('login audit events', () => {
  it('records a successful login with the caller address', async () => {
    await request(h.app).post('/auth/login').send({ email: 'admin@a.example', password: PASSWORD })
    expect(h.auditRows).toHaveLength(1)
    expect(h.auditRows[0]).toMatchObject({ action: 'auth.login_succeeded', actorUserId: admin.id, organizationId: ORG_A })
    expect(h.auditRows[0]!.ipAddress).toBeTruthy()
  })

  it('records a failed login for a known user with the reason, but never the password', async () => {
    await request(h.app).post('/auth/login').send({ email: 'admin@a.example', password: 'wrong-password-123' })
    expect(h.auditRows[0]).toMatchObject({ action: 'auth.login_failed', metadata: { reason: 'bad_password' } })
    expect(JSON.stringify(h.auditRows)).not.toContain('wrong-password-123')
  })

  it('records nothing for an unknown email (it belongs to no organization)', async () => {
    await request(h.app).post('/auth/login').send({ email: 'nobody@a.example', password: PASSWORD })
    expect(h.auditRows).toHaveLength(0)
  })

  it('does not block a login if the audit write fails', async () => {
    h.auditRepo.failNextWrite = true
    const res = await request(h.app).post('/auth/login').send({ email: 'admin@a.example', password: PASSWORD })
    expect(res.status).toBe(200)
  })
})

describe('GET /audit-logs', () => {
  const seed = async (n: number) => {
    for (let i = 0; i < n; i++) {
      await request(h.app).post('/auth/login').send({ email: 'admin@a.example', password: PASSWORD })
    }
  }

  it('requires a token and the audit:read permission', async () => {
    expect((await request(h.app).get('/audit-logs')).status).toBe(401)
    expect((await request(h.app).get('/audit-logs').set('Authorization', await h.bearer(payroll))).status).toBe(403)
  })

  it('shows an ADMIN their own organization newest first, with the actor email', async () => {
    await seed(2)
    h.auditRepo.record({ organizationId: ORG_B, actorUserId: adminB.id, action: 'auth.login_succeeded', entityType: 'User', entityId: adminB.id })
    const res = await request(h.app).get('/audit-logs').set('Authorization', await h.bearer(admin))
    expect(res.status).toBe(200)
    expect(res.body.entries).toHaveLength(2)
    expect(res.body.entries[0].id > res.body.entries[1].id).toBe(true)
    expect(res.body.entries.every((e: { actorEmail: string }) => e.actorEmail === 'admin@a.example')).toBe(true)
    expect(res.body.nextCursor).toBeNull()
  })

  it('pages through results with limit and cursor', async () => {
    await seed(5)
    const auth = await h.bearer(admin)
    const first = await request(h.app).get('/audit-logs?limit=2').set('Authorization', auth)
    expect(first.body.entries).toHaveLength(2)
    expect(first.body.nextCursor).toBeTruthy()
    const second = await request(h.app).get(`/audit-logs?limit=2&cursor=${first.body.nextCursor}`).set('Authorization', auth)
    expect(second.body.entries).toHaveLength(2)
    const third = await request(h.app).get(`/audit-logs?limit=2&cursor=${second.body.nextCursor}`).set('Authorization', auth)
    expect(third.body.entries).toHaveLength(1)
    expect(third.body.nextCursor).toBeNull()
    const ids = [...first.body.entries, ...second.body.entries, ...third.body.entries].map((e: { id: string }) => e.id)
    expect(new Set(ids).size).toBe(5)
  })

  it('rejects a bad limit or cursor', async () => {
    const auth = await h.bearer(admin)
    expect((await request(h.app).get('/audit-logs?limit=500').set('Authorization', auth)).status).toBe(400)
    expect((await request(h.app).get('/audit-logs?cursor=nope').set('Authorization', auth)).status).toBe(400)
  })
})
