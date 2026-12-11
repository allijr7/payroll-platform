import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UserRecord } from '../auth/auth.repository.js'
import { ORG_A, ORG_B, createHarness, makeUser } from '../test/harness.js'

let admin: UserRecord, hr: UserRecord, payroll: UserRecord, approver: UserRecord, staff: UserRecord, adminB: UserRecord
let h: ReturnType<typeof createHarness>
let employeeId: string // an employee in organization A
let otherOrgEmployeeId: string // an employee in organization B

const PERSON = {
  employeeNumber: 'EMP-001', firstName: 'Wanjiru', lastName: 'Kamau', nationalId: '31415926', kraPin: 'A012345678Z',
  jobTitle: 'Driver', hireDate: '2026-01-15',
}

const as = async (who: UserRecord) => ({ Authorization: await h.bearer(who) })

beforeEach(async () => {
  admin = makeUser(ORG_A, 'ADMIN', 'admin@a.example')
  hr = makeUser(ORG_A, 'HR_OFFICER', 'hr@a.example')
  payroll = makeUser(ORG_A, 'PAYROLL_OFFICER', 'payroll@a.example')
  approver = makeUser(ORG_A, 'APPROVER', 'approver@a.example')
  staff = makeUser(ORG_A, 'EMPLOYEE', 'staff@a.example')
  adminB = makeUser(ORG_B, 'ADMIN', 'admin@b.example')
  h = createHarness([admin, hr, payroll, approver, staff, adminB])
  employeeId = (await request(h.app).post('/employees').set(await as(hr)).send(PERSON)).body.employee.id
  otherOrgEmployeeId = (await request(h.app).post('/employees').set(await as(adminB)).send(PERSON)).body.employee.id
  h.auditRows.length = 0
})

const url = (id = employeeId) => `/employees/${id}/contracts`
const create = async (body: object, who = hr, id = employeeId) => request(h.app).post(url(id)).set(await as(who)).send(body)
const list = async (who = hr, id = employeeId) => request(h.app).get(url(id)).set(await as(who))
const update = async (contractId: string, body: object, who = hr, id = employeeId) =>
  request(h.app).patch(`${url(id)}/${contractId}`).set(await as(who)).send(body)

const PERMANENT = { contractType: 'PERMANENT', startDate: '2026-01-15' }
const FIXED = { contractType: 'FIXED_TERM', startDate: '2026-01-15', endDate: '2026-06-30' }

describe('creating a contract', () => {
  it('creates a permanent contract and works out its status from today (2026-10-15)', async () => {
    const res = await create({ ...PERMANENT, notes: '  3 month probation ' })
    expect(res.status).toBe(201)
    expect(res.body.contract).toMatchObject({
      employeeId, contractType: 'PERMANENT', startDate: '2026-01-15', endDate: null, notes: '3 month probation', status: 'ACTIVE',
    })
  })

  it('reports ended and upcoming contracts as such', async () => {
    expect((await create(FIXED)).body.contract.status).toBe('ENDED')
    expect((await create({ contractType: 'FIXED_TERM', startDate: '2026-12-01', endDate: '2027-05-31' })).body.contract.status).toBe('UPCOMING')
  })

  it('turns blank notes into "no notes"', async () => {
    expect((await create({ ...PERMANENT, notes: '   ' })).body.contract.notes).toBeNull()
  })

  it('logs the creation with the kind and dates, and nothing about pay', async () => {
    const res = await create(FIXED)
    expect(h.auditRows).toHaveLength(1)
    expect(h.auditRows[0]).toMatchObject({
      action: 'contract.created',
      entityType: 'EmploymentContract',
      entityId: res.body.contract.id,
      actorUserId: hr.id,
      metadata: { employeeId, contractType: 'FIXED_TERM', startDate: '2026-01-15', endDate: '2026-06-30' },
    })
  })

  it.each([
    ['a permanent contract with an end date', { ...PERMANENT, endDate: '2026-12-31' }, 'endDate'],
    ['a fixed-term contract without an end date', { contractType: 'FIXED_TERM', startDate: '2026-01-15' }, 'endDate'],
    ['an internship without an end date', { contractType: 'INTERN', startDate: '2026-01-15' }, 'endDate'],
    ['an end date before the start date', { ...FIXED, endDate: '2026-01-01' }, 'endDate'],
    ['an unknown type', { contractType: 'FREELANCE', startDate: '2026-01-15' }, 'contractType'],
    ['a badly formatted date', { ...PERMANENT, startDate: '15/01/2026' }, 'startDate'],
  ])('rejects %s, pointing at the right field', async (_label, body, field) => {
    const res = await create(body)
    expect(res.status).toBe(400)
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toContain(field)
    expect(h.contracts).toHaveLength(0)
  })
})

describe('contracts never overlap', () => {
  it('refuses a second contract that overlaps the first, and says which one', async () => {
    await create(FIXED)
    const res = await create({ contractType: 'CASUAL', startDate: '2026-06-15', endDate: '2026-07-15' })
    expect(res.status).toBe(409)
    expect(res.body.error.message).toContain('fixed-term')
    expect(res.body.error.message).toContain('2026-01-15 to 2026-06-30')
    expect(h.contracts).toHaveLength(1)
    expect(h.auditRows).toHaveLength(1) // only the first creation was logged
  })

  it('allows the next contract to start the very next day', async () => {
    await create(FIXED)
    expect((await create({ contractType: 'PERMANENT', startDate: '2026-07-01' })).status).toBe(201)
  })

  it('does not allow starting on the last day of the previous contract', async () => {
    await create(FIXED)
    expect((await create({ contractType: 'PERMANENT', startDate: '2026-06-30' })).status).toBe(409)
  })

  it('treats an open-ended contract as running forever until it is ended', async () => {
    await create(PERMANENT)
    const clash = await create({ contractType: 'FIXED_TERM', startDate: '2027-03-01', endDate: '2027-06-30' })
    expect(clash.status).toBe(409)
    expect(clash.body.error.message).toContain('no end date')
  })

  it('lets two different employees have contracts at the same time', async () => {
    const other = (await request(h.app).post('/employees').set(await as(hr)).send({ ...PERSON, employeeNumber: 'EMP-002', nationalId: '27182818', kraPin: 'A023456789Y' })).body.employee.id
    await create(PERMANENT)
    expect((await create(PERMANENT, hr, other)).status).toBe(201)
  })
})

describe('listing contracts', () => {
  it('shows the newest first, each with its status', async () => {
    await create(FIXED)
    await create({ contractType: 'PERMANENT', startDate: '2026-07-01' })
    const res = await list()
    expect(res.status).toBe(200)
    expect(res.body.contracts.map((c: { startDate: string; status: string }) => [c.startDate, c.status])).toEqual([
      ['2026-07-01', 'ACTIVE'],
      ['2026-01-15', 'ENDED'],
    ])
  })

  it('is empty for an employee with no contracts', async () => {
    expect((await list()).body.contracts).toEqual([])
  })
})

describe('changing a contract', () => {
  it('ends an open-ended contract (someone leaving) and logs the before and after', async () => {
    const id = (await create(PERMANENT)).body.contract.id
    h.auditRows.length = 0
    const res = await update(id, { endDate: '2026-11-30' })
    expect(res.status).toBe(200)
    expect(res.body.contract).toMatchObject({ endDate: '2026-11-30', status: 'ACTIVE' })
    expect(h.auditRows[0]).toMatchObject({
      action: 'contract.updated',
      metadata: { employeeId, changed: ['endDate'], endDate: { from: null, to: '2026-11-30' } },
    })
  })

  it('can extend a fixed-term contract, unless that runs into the next one', async () => {
    const first = (await create(FIXED)).body.contract.id
    await create({ contractType: 'PERMANENT', startDate: '2026-09-01' })
    expect((await update(first, { endDate: '2026-08-31' })).status).toBe(200)
    expect((await update(first, { endDate: '2026-09-01' })).status).toBe(409)
  })

  it('cannot give a fixed-term contract or an internship no end at all', async () => {
    const fixed = (await create(FIXED)).body.contract.id
    const intern = (await create({ contractType: 'INTERN', startDate: '2027-01-01', endDate: '2027-03-31' })).body.contract.id
    expect((await update(fixed, { endDate: null })).body.error.details[0].message).toBe('A fixed-term contract needs an end date')
    expect((await update(intern, { endDate: null })).body.error.details[0].message).toBe('An internship needs an end date')
  })

  it('refuses an end date before the start date', async () => {
    const id = (await create(PERMANENT)).body.contract.id
    expect((await update(id, { endDate: '2026-01-14' })).status).toBe(400)
  })

  it('can add notes without touching the dates', async () => {
    const id = (await create(FIXED)).body.contract.id
    h.auditRows.length = 0
    const res = await update(id, { notes: 'renewed twice' })
    expect(res.body.contract).toMatchObject({ notes: 'renewed twice', endDate: '2026-06-30' })
    expect(h.auditRows[0]?.metadata).toEqual({ employeeId, changed: ['notes'] })
  })

  it('writes nothing when nothing really changes', async () => {
    const id = (await create(FIXED)).body.contract.id
    h.auditRows.length = 0
    expect((await update(id, { endDate: '2026-06-30' })).status).toBe(200)
    expect(h.auditRows).toHaveLength(0)
  })

  it('cannot change the type or the start date: a different arrangement is a new contract', async () => {
    const id = (await create(FIXED)).body.contract.id
    const res = await update(id, { contractType: 'PERMANENT', startDate: '2020-01-01', notes: 'x' })
    expect(res.body.contract).toMatchObject({ contractType: 'FIXED_TERM', startDate: '2026-01-15' })
  })

  it('needs something to change', async () => {
    const id = (await create(FIXED)).body.contract.id
    expect((await update(id, {})).status).toBe(400)
  })
})

describe('who may do what', () => {
  it('lets HR and administrators write, and everyone who can read employees read', async () => {
    expect((await create(PERMANENT, admin)).status).toBe(201)
    for (const who of [hr, payroll, approver, admin]) expect((await list(who)).status).toBe(200)
  })

  it('stops payroll officers, approvers and employees from changing contracts', async () => {
    const id = (await create(PERMANENT)).body.contract.id
    for (const who of [payroll, approver, staff]) {
      expect((await create({ ...FIXED, startDate: '2020-01-01', endDate: '2020-06-30' }, who)).status).toBe(403)
      expect((await update(id, { endDate: '2026-12-31' }, who)).status).toBe(403)
    }
  })

  it('keeps plain employees out of the list too', async () => {
    expect((await list(staff)).status).toBe(403)
  })

  it('needs a login', async () => {
    expect((await request(h.app).get(url())).status).toBe(401)
    expect((await request(h.app).post(url()).send(PERMANENT)).status).toBe(401)
  })
})

describe('keeping organizations apart', () => {
  it('cannot see or add contracts for another organization\'s employee', async () => {
    expect((await list(hr, otherOrgEmployeeId)).status).toBe(404)
    expect((await create(PERMANENT, hr, otherOrgEmployeeId)).status).toBe(404)
  })

  it('cannot reach a contract through the wrong employee or organization', async () => {
    const mine = (await create(PERMANENT)).body.contract.id
    const other = (await request(h.app).post('/employees').set(await as(hr)).send({ ...PERSON, employeeNumber: 'EMP-002', nationalId: '27182818', kraPin: 'A023456789Y' })).body.employee.id
    expect((await update(mine, { endDate: '2026-12-31' }, hr, other)).status).toBe(404) // right contract, wrong employee
    expect((await update(mine, { endDate: '2026-12-31' }, adminB, otherOrgEmployeeId)).status).toBe(404) // another organization
    expect(h.contracts[0]!.endDate).toBeNull()
  })

  it('treats ids that are not UUIDs as "not found"', async () => {
    expect((await list(hr, 'nope')).status).toBe(404)
    expect((await update('nope', { endDate: '2026-12-31' })).status).toBe(404)
  })
})