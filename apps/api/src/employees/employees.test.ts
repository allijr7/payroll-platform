import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UserRecord } from '../auth/auth.repository.js'
import { ORG_A, ORG_B, createHarness, makeUser } from '../test/harness.js'

let admin: UserRecord, hr: UserRecord, payroll: UserRecord, approver: UserRecord, staff: UserRecord, adminB: UserRecord
let h: ReturnType<typeof createHarness>

beforeEach(() => {
  admin = makeUser(ORG_A, 'ADMIN', 'admin@a.example')
  hr = makeUser(ORG_A, 'HR_OFFICER', 'hr@a.example')
  payroll = makeUser(ORG_A, 'PAYROLL_OFFICER', 'payroll@a.example')
  approver = makeUser(ORG_A, 'APPROVER', 'approver@a.example')
  staff = makeUser(ORG_A, 'EMPLOYEE', 'staff@a.example')
  adminB = makeUser(ORG_B, 'ADMIN', 'admin@b.example')
  h = createHarness([admin, hr, payroll, approver, staff, adminB])
})

const WANJIRU = {
  employeeNumber: 'EMP-001',
  firstName: 'Wanjiru',
  lastName: 'Kamau',
  nationalId: '31415926',
  kraPin: 'A012345678Z',
  nssfNumber: '987654321',
  dateOfBirth: '1990-05-20',
  phone: '0712 345 678',
  jobTitle: 'Driver',
  hireDate: '2026-01-15',
}
const OTIENO = { ...WANJIRU, employeeNumber: 'EMP-002', firstName: 'Brian', lastName: 'Otieno', nationalId: '23456789', kraPin: 'A023456789Y' }

const as = async (who: UserRecord) => ({ Authorization: await h.bearer(who) })
const create = async (body: object, who = hr) => request(h.app).post('/employees').set(await as(who)).send(body)
const get = async (url: string, who = hr) => request(h.app).get(url).set(await as(who))
const patch = async (id: string, body: object, who = hr) => request(h.app).patch(`/employees/${id}`).set(await as(who)).send(body)

describe('POST /employees', () => {
  it('lets HR create an employee, normalising the details', async () => {
    const res = await create(WANJIRU)
    expect(res.status).toBe(201)
    expect(res.body.employee).toMatchObject({
      employeeNumber: 'EMP-001',
      status: 'ACTIVE',
      phone: '+254712345678',
      kraPin: 'A012345678Z',
      sensitiveVisible: true,
      login: null,
    })
  })

  it('logs the creation WITHOUT any ID number, KRA PIN or other sensitive detail', async () => {
    await create(WANJIRU)
    expect(h.auditRows).toHaveLength(1)
    expect(h.auditRows[0]).toMatchObject({ action: 'employee.created', metadata: { employeeNumber: 'EMP-001' } })
    const log = JSON.stringify(h.auditRows)
    for (const secret of ['31415926', 'A012345678Z', '987654321', '1990-05-20', '0712', '+254712345678']) {
      expect(log).not.toContain(secret)
    }
  })

  it.each([
    ['employeeNumber', { employeeNumber: 'emp-001' }],
    ['nationalId', { nationalId: '31415926' }],
    ['kraPin', { kraPin: 'a012345678z' }],
  ])('rejects a duplicate %s with a 409 naming the field', async (field, overrides) => {
    await create(WANJIRU)
    const res = await create({ ...OTIENO, ...overrides })
    expect(res.status).toBe(409)
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toContain(field)
    expect(h.auditRows).toHaveLength(1)
  })

  it('allows the same numbers in another organization', async () => {
    await create(WANJIRU)
    expect((await create(WANJIRU, adminB)).status).toBe(201)
  })

  it('only accepts departments from your own organization that are still active', async () => {
    const mine = (await request(h.app).post('/departments').set(await as(hr)).send({ name: 'Ops' })).body.department
    const theirs = (await request(h.app).post('/departments').set(await as(adminB)).send({ name: 'Ops' })).body.department
    expect((await create({ ...WANJIRU, departmentId: theirs.id })).status).toBe(400)
    expect((await create({ ...WANJIRU, departmentId: mine.id })).status).toBe(201)

    await request(h.app).patch(`/departments/${mine.id}`).set(await as(hr)).send({ isActive: false })
    expect((await create({ ...OTIENO, departmentId: mine.id })).status).toBe(400)
  })

  it('returns field-level validation details', async () => {
    const res = await create({ ...WANJIRU, kraPin: 'nope', phone: '123', hireDate: '15/01/2026' })
    expect(res.status).toBe(400)
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toEqual(expect.arrayContaining(['kraPin', 'phone', 'hireDate']))
  })

  it.each([['payroll', 'PAYROLL_OFFICER'], ['approver', 'APPROVER'], ['staff', 'EMPLOYEE']])('is forbidden to the %s user', async (who) => {
    const user = { payroll, approver, staff }[who as 'payroll' | 'approver' | 'staff']
    expect((await create(WANJIRU, user)).status).toBe(403)
  })
})

describe('reading employees', () => {
  it('shows sensitive details to HR and payroll but hides them from approvers', async () => {
    await create(WANJIRU)
    for (const who of [hr, payroll]) {
      const res = await get('/employees', who)
      expect(res.body.employees[0]).toMatchObject({ sensitiveVisible: true, nationalId: '31415926', kraPin: 'A012345678Z', dateOfBirth: '1990-05-20' })
    }
    const res = await get('/employees', approver)
    expect(res.status).toBe(200)
    expect(res.body.employees[0]).toMatchObject({
      sensitiveVisible: false, nationalId: null, kraPin: null, nssfNumber: null, shaNumber: null, dateOfBirth: null,
      firstName: 'Wanjiru', employeeNumber: 'EMP-001',
    })
    expect(JSON.stringify(res.body)).not.toContain('31415926')
    expect(JSON.stringify(res.body)).not.toContain('A012345678Z')
  })

  it('hides them on the single-employee endpoint too', async () => {
    const id = (await create(WANJIRU)).body.employee.id
    const res = await get(`/employees/${id}`, approver)
    expect(res.body.employee).toMatchObject({ sensitiveVisible: false, nationalId: null })
  })

  it('is closed to plain employees', async () => {
    expect((await get('/employees', staff)).status).toBe(403)
  })

  it('never shows another organization’s employees', async () => {
    const id = (await create(WANJIRU)).body.employee.id
    expect((await get('/employees', adminB)).body.employees).toEqual([])
    expect((await get(`/employees/${id}`, adminB)).status).toBe(404)
  })

  it('returns 404 for an id that is not a UUID', async () => {
    expect((await get('/employees/nope')).status).toBe(404)
  })

  it('filters by status, department and a multi-word name search', async () => {
    const dept = (await request(h.app).post('/departments').set(await as(hr)).send({ name: 'Ops' })).body.department
    await create({ ...WANJIRU, departmentId: dept.id })
    const otieno = (await create(OTIENO)).body.employee
    await patch(otieno.id, { status: 'ON_LEAVE' })

    expect((await get('/employees?status=ON_LEAVE')).body.employees.map((e: { lastName: string }) => e.lastName)).toEqual(['Otieno'])
    expect((await get(`/employees?departmentId=${dept.id}`)).body.employees.map((e: { lastName: string }) => e.lastName)).toEqual(['Kamau'])
    expect((await get('/employees?search=wanj kam')).body.employees).toHaveLength(1)
    expect((await get('/employees?search=EMP-002')).body.employees).toHaveLength(1)
    expect((await get('/employees?search=nobody')).body.employees).toHaveLength(0)
  })

  it('pages with limit and cursor, ordered by employee number', async () => {
    for (let i = 1; i <= 5; i++) {
      await create({ ...WANJIRU, employeeNumber: `E-${i}`, nationalId: `1000000${i}`, kraPin: `A00000000${i}Z` })
    }
    const first = await get('/employees?limit=2')
    expect(first.body.employees.map((e: { employeeNumber: string }) => e.employeeNumber)).toEqual(['E-1', 'E-2'])
    const second = await get(`/employees?limit=2&cursor=${first.body.nextCursor}`)
    expect(second.body.employees.map((e: { employeeNumber: string }) => e.employeeNumber)).toEqual(['E-3', 'E-4'])
    const third = await get(`/employees?limit=2&cursor=${second.body.nextCursor}`)
    expect(third.body.employees).toHaveLength(1)
    expect(third.body.nextCursor).toBeNull()
  })

  it('rejects a bad filter', async () => {
    expect((await get('/employees?limit=999')).status).toBe(400)
    expect((await get('/employees?status=FIRED')).status).toBe(400)
  })
})

describe('PATCH /employees/:id', () => {
  let id: string
  beforeEach(async () => {
    id = (await create(WANJIRU)).body.employee.id
    h.auditRows.length = 0
  })

  it('updates fields and logs only the NAMES of what changed', async () => {
    const res = await patch(id, { jobTitle: 'Senior Driver', phone: '0733 000 111' })
    expect(res.status).toBe(200)
    expect(res.body.employee).toMatchObject({ jobTitle: 'Senior Driver', phone: '+254733000111' })
    expect(h.auditRows).toHaveLength(1)
    expect(h.auditRows[0]).toMatchObject({ action: 'employee.updated', metadata: { changed: ['phone', 'jobTitle'] } })
    expect(JSON.stringify(h.auditRows)).not.toContain('Senior Driver')
    expect(JSON.stringify(h.auditRows)).not.toContain('733000111')
  })

  it('writes nothing when nothing really changes', async () => {
    const res = await patch(id, { jobTitle: 'Driver', firstName: 'Wanjiru' })
    expect(res.status).toBe(200)
    expect(h.auditRows).toHaveLength(0)
  })

  it('clears optional fields with null', async () => {
    const res = await patch(id, { phone: null, nssfNumber: null })
    expect(res.body.employee.phone).toBeNull()
    expect(res.body.employee.nssfNumber).toBeNull()
  })

  it('terminates with a date, logging the status change', async () => {
    const res = await patch(id, { status: 'TERMINATED', terminationDate: '2026-09-30' })
    expect(res.status).toBe(200)
    expect(res.body.employee).toMatchObject({ status: 'TERMINATED', terminationDate: '2026-09-30' })
    expect(h.auditRows.map((r) => r.action).sort()).toEqual(['employee.status_changed', 'employee.updated'])
    expect(h.auditRows.find((r) => r.action === 'employee.status_changed')!.metadata).toEqual({ from: 'ACTIVE', to: 'TERMINATED' })
  })

  it('will not terminate without a date, or date a non-terminated employee', async () => {
    expect((await patch(id, { status: 'TERMINATED' })).status).toBe(400)
    expect((await patch(id, { terminationDate: '2026-09-30' })).status).toBe(400)
    expect(h.auditRows).toHaveLength(0)
  })

  it('will not accept a termination date before the hire date', async () => {
    const res = await patch(id, { status: 'TERMINATED', terminationDate: '2025-12-31' })
    expect(res.status).toBe(400)
    expect(res.body.error.details[0].path).toBe('terminationDate')
  })

  it('reinstates by clearing the termination date at the same time', async () => {
    await patch(id, { status: 'TERMINATED', terminationDate: '2026-09-30' })
    expect((await patch(id, { status: 'ACTIVE' })).status).toBe(400)
    const res = await patch(id, { status: 'ACTIVE', terminationDate: null })
    expect(res.status).toBe(200)
    expect(res.body.employee).toMatchObject({ status: 'ACTIVE', terminationDate: null })
  })

  it('blocks a clash with another employee but allows keeping your own values', async () => {
    await create(OTIENO)
    expect((await patch(id, { nationalId: '23456789' })).status).toBe(409)
    expect((await patch(id, { nationalId: '31415926', jobTitle: 'Lead' })).status).toBe(200)
  })

  it('cannot reach an employee in another organization', async () => {
    expect((await patch(id, { jobTitle: 'Hacked' }, adminB)).status).toBe(404)
  })

  it('validates department changes and empty requests', async () => {
    expect((await patch(id, { departmentId: '0199a000-0000-7000-8000-00000000ffff' })).status).toBe(400)
    expect((await patch(id, {})).status).toBe(400)
  })

  it('is forbidden to payroll officers, approvers and employees', async () => {
    for (const who of [payroll, approver, staff]) expect((await patch(id, { jobTitle: 'X' }, who)).status).toBe(403)
  })
})

describe('linking a login account', () => {
  let employeeId: string
  beforeEach(async () => {
    employeeId = (await create(WANJIRU)).body.employee.id
    h.auditRows.length = 0
  })
  const link = async (userId: string, who = admin, id = employeeId) =>
    request(h.app).put(`/employees/${id}/login`).set(await as(who)).send({ userId })

  it('lets an ADMIN link a user from their organization, and logs it', async () => {
    const res = await link(staff.id)
    expect(res.status).toBe(200)
    expect(res.body.employee.login).toEqual({ userId: staff.id, email: 'staff@a.example' })
    expect(h.auditRows[0]).toMatchObject({ action: 'employee.login_linked', metadata: { loginEmail: 'staff@a.example' } })
  })

  it('rejects a user from another organization', async () => {
    expect((await link(adminB.id)).status).toBe(400)
  })

  it('does not allow one login on two employees, or two logins on one employee', async () => {
    const other = (await create(OTIENO)).body.employee.id
    await link(staff.id)
    expect((await link(staff.id, admin, other)).status).toBe(409)
    expect((await link(payroll.id)).status).toBe(409)
  })

  it('unlinks, logs it, and is harmless when nothing is linked', async () => {
    await link(staff.id)
    h.auditRows.length = 0
    const res = await request(h.app).delete(`/employees/${employeeId}/login`).set(await as(admin))
    expect(res.body.employee.login).toBeNull()
    expect(h.auditRows[0]).toMatchObject({ action: 'employee.login_unlinked' })
    h.auditRows.length = 0
    expect((await request(h.app).delete(`/employees/${employeeId}/login`).set(await as(admin))).status).toBe(200)
    expect(h.auditRows).toHaveLength(0)
  })

  it('needs both employee and user management rights, so HR alone cannot do it', async () => {
    expect((await link(staff.id, hr)).status).toBe(403)
    expect((await request(h.app).delete(`/employees/${employeeId}/login`).set(await as(hr))).status).toBe(403)
  })
})

describe('the user list shows which employee a login belongs to', () => {
  it('reports null before linking and the employee afterwards', async () => {
    const id = (await create(WANJIRU)).body.employee.id
    const listed = async () => (await request(h.app).get('/users').set(await as(admin))).body.users.find((u: { id: string }) => u.id === staff.id)

    expect((await listed()).employee).toBeNull()
    await request(h.app).put(`/employees/${id}/login`).set(await as(admin)).send({ userId: staff.id })
    expect((await listed()).employee).toEqual({ id, employeeNumber: 'EMP-001' })
    await request(h.app).delete(`/employees/${id}/login`).set(await as(admin))
    expect((await listed()).employee).toBeNull()
  })
})
