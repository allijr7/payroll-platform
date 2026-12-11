import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UserRecord } from '../auth/auth.repository.js'
import { ORG_A, ORG_B, createHarness, makeUser } from '../test/harness.js'

let admin: UserRecord, hr: UserRecord, payroll: UserRecord, staff: UserRecord, adminB: UserRecord
let h: ReturnType<typeof createHarness>

beforeEach(() => {
  admin = makeUser(ORG_A, 'ADMIN', 'admin@a.example')
  hr = makeUser(ORG_A, 'HR_OFFICER', 'hr@a.example')
  payroll = makeUser(ORG_A, 'PAYROLL_OFFICER', 'payroll@a.example')
  staff = makeUser(ORG_A, 'EMPLOYEE', 'staff@a.example')
  adminB = makeUser(ORG_B, 'ADMIN', 'admin@b.example')
  h = createHarness([admin, hr, payroll, staff, adminB])
})

const create = async (who: UserRecord, name: string) =>
  request(h.app).post('/departments').set('Authorization', await h.bearer(who)).send({ name })

describe('POST /departments', () => {
  it('lets HR create a department and logs it', async () => {
    const res = await create(hr, '  Finance ')
    expect(res.status).toBe(201)
    expect(res.body.department).toMatchObject({ name: 'Finance', isActive: true })
    expect(h.auditRows[0]).toMatchObject({ action: 'department.created', actorUserId: hr.id, metadata: { name: 'Finance' } })
  })

  it('rejects a duplicate name regardless of letter case', async () => {
    await create(hr, 'Finance')
    expect((await create(hr, 'finance')).status).toBe(409)
    expect(h.auditRows).toHaveLength(1)
  })

  it('allows the same name in different organizations', async () => {
    await create(hr, 'Finance')
    expect((await create(adminB, 'Finance')).status).toBe(201)
  })

  it('rejects an empty name', async () => {
    expect((await create(hr, '   ')).status).toBe(400)
  })

  it('is forbidden to payroll officers and employees', async () => {
    expect((await create(payroll, 'Ops')).status).toBe(403)
    expect((await create(staff, 'Ops')).status).toBe(403)
  })
})

describe('GET /departments', () => {
  it('lists the caller’s departments alphabetically, and only theirs', async () => {
    await create(hr, 'Operations')
    await create(hr, 'Finance')
    await create(adminB, 'Secret B Dept')
    const res = await request(h.app).get('/departments').set('Authorization', await h.bearer(payroll))
    expect(res.status).toBe(200)
    expect(res.body.departments.map((d: { name: string }) => d.name)).toEqual(['Finance', 'Operations'])
  })

  it('is closed to plain employees', async () => {
    expect((await request(h.app).get('/departments').set('Authorization', await h.bearer(staff))).status).toBe(403)
  })
})

describe('PATCH /departments/:id', () => {
  const makeDept = async (name: string) => (await create(hr, name)).body.department.id as string
  const patch = async (id: string, body: object, who = hr) =>
    request(h.app).patch(`/departments/${id}`).set('Authorization', await h.bearer(who)).send(body)

  it('renames and logs the old and new name', async () => {
    const id = await makeDept('Ops')
    const res = await patch(id, { name: 'Operations' })
    expect(res.body.department.name).toBe('Operations')
    expect(h.auditRows.at(-1)).toMatchObject({ action: 'department.renamed', metadata: { from: 'Ops', to: 'Operations' } })
  })

  it('refuses to rename onto an existing name, but allows changing only letter case of its own name', async () => {
    const ops = await makeDept('Ops')
    await makeDept('Finance')
    expect((await patch(ops, { name: 'FINANCE' })).status).toBe(409)
    expect((await patch(ops, { name: 'OPS' })).status).toBe(200)
  })

  it('deactivates and reactivates, logging each', async () => {
    const id = await makeDept('Ops')
    await patch(id, { isActive: false })
    await patch(id, { isActive: true })
    expect(h.auditRows.map((r) => r.action)).toEqual(['department.created', 'department.deactivated', 'department.reactivated'])
  })

  it('writes nothing when nothing changes', async () => {
    const id = await makeDept('Ops')
    await patch(id, { name: 'Ops', isActive: true })
    expect(h.auditRows).toHaveLength(1)
  })

  it('cannot reach a department in another organization', async () => {
    const id = await makeDept('Ops')
    expect((await patch(id, { isActive: false }, adminB)).status).toBe(404)
  })

  it('returns 404 for a bad id and 400 for an empty change; payroll officers are forbidden', async () => {
    const id = await makeDept('Ops')
    expect((await patch('nope', { isActive: false })).status).toBe(404)
    expect((await patch(id, {})).status).toBe(400)
    expect((await patch(id, { isActive: false }, payroll)).status).toBe(403)
  })
})
