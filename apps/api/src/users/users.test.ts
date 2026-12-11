import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { ORG_A, ORG_B, createHarness, makeUser } from '../test/harness.js'
import type { UserRecord } from '../auth/auth.repository.js'

let admin: UserRecord, payroll: UserRecord, staff: UserRecord, adminB: UserRecord
let h: ReturnType<typeof createHarness>

beforeEach(() => {
  admin = makeUser(ORG_A, 'ADMIN', 'admin@a.example')
  payroll = makeUser(ORG_A, 'PAYROLL_OFFICER', 'payroll@a.example')
  staff = makeUser(ORG_A, 'EMPLOYEE', 'staff@a.example')
  adminB = makeUser(ORG_B, 'ADMIN', 'admin@b.example')
  h = createHarness([admin, payroll, staff, adminB])
})

const NEW_USER = { email: 'hr@a.example', role: 'HR_OFFICER', password: 'a-long-enough-pass' }

describe('GET /users', () => {
  it('requires a token', async () => {
    expect((await request(h.app).get('/users')).status).toBe(401)
  })

  it('lets an ADMIN list the users of their own organization, without password hashes', async () => {
    const res = await request(h.app).get('/users').set('Authorization', await h.bearer(admin))
    expect(res.status).toBe(200)
    expect(res.body.users.map((u: { email: string }) => u.email)).toEqual(['admin@a.example', 'payroll@a.example', 'staff@a.example'])
    expect(JSON.stringify(res.body)).not.toContain('passwordHash')
  })

  it('does not leak users from another organization', async () => {
    const res = await request(h.app).get('/users').set('Authorization', await h.bearer(adminB))
    expect(res.body.users.map((u: { email: string }) => u.email)).toEqual(['admin@b.example'])
  })

  it.each([['payroll'], ['staff']])('forbids the %s user', async (who) => {
    const res = await request(h.app).get('/users').set('Authorization', await h.bearer(who === 'payroll' ? payroll : staff))
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('FORBIDDEN')
  })
})

describe('POST /users', () => {
  it('lets an ADMIN create a user in their organization and records it in the audit log', async () => {
    const res = await request(h.app).post('/users').set('Authorization', await h.bearer(admin)).send(NEW_USER)
    expect(res.status).toBe(201)
    expect(res.body.user).toMatchObject({ email: 'hr@a.example', role: 'HR_OFFICER', isActive: true })
    expect(JSON.stringify(res.body)).not.toContain('a-long-enough-pass')

    const created = h.users.find((u) => u.email === 'hr@a.example')!
    expect(created.organizationId).toBe(ORG_A)
    expect(created.passwordHash).not.toBe('a-long-enough-pass')
    expect(created.passwordHash.startsWith('$2')).toBe(true)

    expect(h.auditRows).toHaveLength(1)
    expect(h.auditRows[0]).toMatchObject({
      organizationId: ORG_A,
      action: 'user.created',
      actorUserId: admin.id,
      entityId: created.id,
      metadata: { email: 'hr@a.example', role: 'HR_OFFICER' },
    })
    expect(JSON.stringify(h.auditRows)).not.toContain('a-long-enough-pass')
    expect(JSON.stringify(h.auditRows)).not.toContain(created.passwordHash)
  })

  it('ignores any organization the caller tries to name in the body', async () => {
    await request(h.app).post('/users').set('Authorization', await h.bearer(admin)).send({ ...NEW_USER, organizationId: ORG_B })
    expect(h.users.find((u) => u.email === 'hr@a.example')!.organizationId).toBe(ORG_A)
  })

  it('rejects a duplicate email with 409 and writes no audit row', async () => {
    const res = await request(h.app).post('/users').set('Authorization', await h.bearer(admin)).send({ ...NEW_USER, email: 'STAFF@a.example' })
    expect(res.status).toBe(409)
    expect(h.auditRows).toHaveLength(0)
  })

  it('rejects weak passwords and unknown roles', async () => {
    const auth = await h.bearer(admin)
    expect((await request(h.app).post('/users').set('Authorization', auth).send({ ...NEW_USER, password: 'short' })).status).toBe(400)
    expect((await request(h.app).post('/users').set('Authorization', auth).send({ ...NEW_USER, role: 'SUPERUSER' })).status).toBe(400)
  })

  it('forbids non-admins', async () => {
    expect((await request(h.app).post('/users').set('Authorization', await h.bearer(payroll)).send(NEW_USER)).status).toBe(403)
  })

  it('creates a user who can then log in', async () => {
    await request(h.app).post('/users').set('Authorization', await h.bearer(admin)).send(NEW_USER)
    const login = await request(h.app).post('/auth/login').send({ email: 'hr@a.example', password: 'a-long-enough-pass' })
    expect(login.status).toBe(200)
    expect(login.body.user.role).toBe('HR_OFFICER')
  })
})

describe('PATCH /users/:id', () => {
  it('changes a role and logs the before and after', async () => {
    const res = await request(h.app).patch(`/users/${staff.id}`).set('Authorization', await h.bearer(admin)).send({ role: 'APPROVER' })
    expect(res.status).toBe(200)
    expect(res.body.user.role).toBe('APPROVER')
    expect(h.auditRows).toHaveLength(1)
    expect(h.auditRows[0]).toMatchObject({
      action: 'user.role_changed',
      entityId: staff.id,
      metadata: { email: 'staff@a.example', from: 'EMPLOYEE', to: 'APPROVER' },
    })
  })

  it('deactivates and reactivates, logging each', async () => {
    const auth = await h.bearer(admin)
    await request(h.app).patch(`/users/${staff.id}`).set('Authorization', auth).send({ isActive: false })
    await request(h.app).patch(`/users/${staff.id}`).set('Authorization', auth).send({ isActive: true })
    expect(h.auditRows.map((r) => r.action)).toEqual(['user.deactivated', 'user.reactivated'])
  })

  it('logs both events when role and status change together', async () => {
    await request(h.app).patch(`/users/${staff.id}`).set('Authorization', await h.bearer(admin)).send({ role: 'HR_OFFICER', isActive: false })
    expect(h.auditRows.map((r) => r.action).sort()).toEqual(['user.deactivated', 'user.role_changed'])
  })

  it('writes nothing when nothing actually changes', async () => {
    const res = await request(h.app).patch(`/users/${staff.id}`).set('Authorization', await h.bearer(admin)).send({ role: 'EMPLOYEE' })
    expect(res.status).toBe(200)
    expect(h.auditRows).toHaveLength(0)
  })

  it('cuts a deactivated user off immediately', async () => {
    const staffAuth = await h.bearer(staff)
    await request(h.app).patch(`/users/${staff.id}`).set('Authorization', await h.bearer(admin)).send({ isActive: false })
    expect((await request(h.app).get('/auth/me').set('Authorization', staffAuth)).status).toBe(401)
  })

  it('stops admins changing their own role or status', async () => {
    const auth = await h.bearer(admin)
    expect((await request(h.app).patch(`/users/${admin.id}`).set('Authorization', auth).send({ role: 'EMPLOYEE' })).status).toBe(403)
    expect((await request(h.app).patch(`/users/${admin.id}`).set('Authorization', auth).send({ isActive: false })).status).toBe(403)
  })

  it('cannot reach a user in another organization', async () => {
    const res = await request(h.app).patch(`/users/${adminB.id}`).set('Authorization', await h.bearer(admin)).send({ isActive: false })
    expect(res.status).toBe(404)
    expect(adminB.isActive).toBe(true)
  })

  it('returns 404 for an id that is not a UUID and 400 for an empty change', async () => {
    const auth = await h.bearer(admin)
    expect((await request(h.app).patch('/users/not-a-uuid').set('Authorization', auth).send({ isActive: false })).status).toBe(404)
    expect((await request(h.app).patch(`/users/${staff.id}`).set('Authorization', auth).send({})).status).toBe(400)
  })

  it('forbids non-admins', async () => {
    expect((await request(h.app).patch(`/users/${staff.id}`).set('Authorization', await h.bearer(payroll)).send({ isActive: false })).status).toBe(403)
  })
})
