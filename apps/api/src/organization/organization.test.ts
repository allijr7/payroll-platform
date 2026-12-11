import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UserRecord } from '../auth/auth.repository.js'
import { ORG_A, ORG_B, createHarness, makeUser } from '../test/harness.js'

let admin: UserRecord, hr: UserRecord, staff: UserRecord, adminB: UserRecord
let h: ReturnType<typeof createHarness>

beforeEach(() => {
  admin = makeUser(ORG_A, 'ADMIN', 'admin@a.example')
  hr = makeUser(ORG_A, 'HR_OFFICER', 'hr@a.example')
  staff = makeUser(ORG_A, 'EMPLOYEE', 'staff@a.example')
  adminB = makeUser(ORG_B, 'ADMIN', 'admin@b.example')
  h = createHarness([admin, hr, staff, adminB])
})

describe('GET /organization', () => {
  it('requires a token', async () => {
    expect((await request(h.app).get('/organization')).status).toBe(401)
  })

  it('shows staff roles their own organization', async () => {
    const res = await request(h.app).get('/organization').set('Authorization', await h.bearer(hr))
    expect(res.status).toBe(200)
    expect(res.body.organization).toMatchObject({ id: ORG_A, name: 'Acme Ltd' })
  })

  it('never shows another organization', async () => {
    const res = await request(h.app).get('/organization').set('Authorization', await h.bearer(adminB))
    expect(res.body.organization.name).toBe('Globex Ltd')
  })

  it('is closed to plain employees', async () => {
    expect((await request(h.app).get('/organization').set('Authorization', await h.bearer(staff))).status).toBe(403)
  })
})

describe('PATCH /organization', () => {
  it('lets an ADMIN update details and logs which fields changed', async () => {
    const res = await request(h.app)
      .patch('/organization')
      .set('Authorization', await h.bearer(admin))
      .send({ name: 'Acme Logistics Ltd', kraPin: 'p051234567a', nssfEmployerNumber: '123456' })
    expect(res.status).toBe(200)
    expect(res.body.organization).toMatchObject({ name: 'Acme Logistics Ltd', kraPin: 'P051234567A', nssfEmployerNumber: '123456' })
    expect(h.auditRows).toHaveLength(1)
    expect(h.auditRows[0]).toMatchObject({
      action: 'organization.updated',
      entityType: 'Organization',
      metadata: { changed: ['name', 'kraPin', 'nssfEmployerNumber'] },
    })
  })

  it('clears an optional field with null', async () => {
    await request(h.app).patch('/organization').set('Authorization', await h.bearer(admin)).send({ kraPin: 'P051234567A' })
    const res = await request(h.app).patch('/organization').set('Authorization', await h.bearer(admin)).send({ kraPin: null })
    expect(res.body.organization.kraPin).toBeNull()
  })

  it('writes nothing when nothing really changes', async () => {
    const res = await request(h.app).patch('/organization').set('Authorization', await h.bearer(admin)).send({ name: 'Acme Ltd' })
    expect(res.status).toBe(200)
    expect(h.auditRows).toHaveLength(0)
  })

  it('only ever changes the caller’s own organization, even if another id is sent', async () => {
    await request(h.app)
      .patch('/organization')
      .set('Authorization', await h.bearer(admin))
      .send({ name: 'Renamed', id: ORG_B, organizationId: ORG_B })
    expect(h.organizations[ORG_A]!.name).toBe('Renamed')
    expect(h.organizations[ORG_B]!.name).toBe('Globex Ltd')
  })

  it('rejects a malformed KRA PIN and an empty change', async () => {
    const auth = await h.bearer(admin)
    expect((await request(h.app).patch('/organization').set('Authorization', auth).send({ kraPin: 'not-a-pin' })).status).toBe(400)
    expect((await request(h.app).patch('/organization').set('Authorization', auth).send({})).status).toBe(400)
  })

  it('is forbidden to HR and employees', async () => {
    expect((await request(h.app).patch('/organization').set('Authorization', await h.bearer(hr)).send({ name: 'X' })).status).toBe(403)
    expect((await request(h.app).patch('/organization').set('Authorization', await h.bearer(staff)).send({ name: 'X' })).status).toBe(403)
  })
})
