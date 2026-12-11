import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UserRecord } from '../auth/auth.repository.js'
import { ORG_A, ORG_B, createHarness, makeUser } from '../test/harness.js'

let admin: UserRecord, hr: UserRecord, payroll: UserRecord, approver: UserRecord, staff: UserRecord, adminB: UserRecord
let h: ReturnType<typeof createHarness>
let wanjiru: string // hired 2026-01-15, in organization A
let amina: string // hired 2026-01-15, in organization A
let otherOrgEmployee: string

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
  const employee = async (who: UserRecord, body: object) => (await request(h.app).post('/employees').set(await as(who)).send(body)).body.employee.id
  wanjiru = await employee(hr, PERSON)
  amina = await employee(hr, { ...PERSON, employeeNumber: 'EMP-002', firstName: 'Amina', lastName: 'Hassan', nationalId: '27182818', kraPin: 'A023456789Y' })
  otherOrgEmployee = await employee(adminB, PERSON)
  h.auditRows.length = 0
})

const setBasic = async (employeeId: string, amount: string, effectiveFrom = '2026-01-01') =>
  request(h.app).post(`/employees/${employeeId}/pay-items`).set(await as(hr)).send({ kind: 'BASIC_SALARY', amount, effectiveFrom })
const create = async (body: object, who = hr) => request(h.app).post('/payroll-inputs').set(await as(who)).send(body)
const list = async (query: string, who = hr) => request(h.app).get(`/payroll-inputs${query}`).set(await as(who))
const update = async (id: string, body: object, who = hr) => request(h.app).patch(`/payroll-inputs/${id}`).set(await as(who)).send(body)
const remove = async (id: string, who = hr) => request(h.app).delete(`/payroll-inputs/${id}`).set(await as(who))

const bonus = (employeeId = wanjiru, extra: object = {}) => ({ employeeId, period: '2026-10', kind: 'BONUS', amount: '5000.50', ...extra })

describe('adding ordinary inputs', () => {
  it('stores a bonus with its details and the amount as exact text', async () => {
    const res = await create(bonus(wanjiru, { description: ' Q3 target ' }))
    expect(res.status).toBe(201)
    expect(res.body.input).toMatchObject({
      employeeId: wanjiru, employeeNumber: 'EMP-001', employeeName: 'Wanjiru Kamau', period: '2026-10', kind: 'BONUS',
      description: 'Q3 target', amount: '5000.50', isTaxable: true, quantity: null, overtimeRate: null,
    })
  })

  it('keeps an extra earning non-taxable when asked, and never lets a deduction be taxable', async () => {
    expect((await create(bonus(wanjiru, { kind: 'EXTRA_EARNING', description: 'Mileage', isTaxable: false }))).body.input.isTaxable).toBe(false)
    expect((await create(bonus(wanjiru, { kind: 'DEDUCTION', description: 'Advance', isTaxable: true }))).body.input.isTaxable).toBe(false)
  })

  it('allows several of the same kind in one month', async () => {
    expect((await create(bonus())).status).toBe(201)
    expect((await create(bonus())).status).toBe(201)
    expect((await list('?period=2026-10')).body.inputs).toHaveLength(2)
  })

  // Each row builds its body when the test RUNS, because the employee only exists once beforeEach has run
  it.each([
    ['a zero amount', (id: string) => bonus(id, { amount: '0' }), 'amount'],
    ['floating-point leftovers', (id: string) => bonus(id, { amount: 0.1 + 0.2 }), 'amount'],
    ['no description on a deduction', (id: string) => bonus(id, { kind: 'DEDUCTION' }), 'description'],
    ['a bad month', (id: string) => bonus(id, { period: 'October' }), 'period'],
    ['an unknown kind', (id: string) => bonus(id, { kind: 'GIFT' }), 'kind'],
    ['hours on a bonus', (id: string) => bonus(id, { quantity: '5' }), 'quantity'],
  ])('rejects %s, pointing at the right field', async (_label, body, field) => {
    const res = await create(body(wanjiru))
    expect(res.status).toBe(400)
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toContain(field)
    expect(h.payrollInputs).toHaveLength(0)
  })

  it('logs the addition by employee, month and kind, with no amounts', async () => {
    const res = await create(bonus(wanjiru, { amount: '7777.77' }))
    expect(h.auditRows).toHaveLength(1)
    expect(h.auditRows[0]).toMatchObject({
      action: 'payroll_input.created', entityType: 'PayrollInput', entityId: res.body.input.id, actorUserId: hr.id,
      metadata: { employeeId: wanjiru, period: '2026-10', kind: 'BONUS' },
    })
    expect(JSON.stringify(h.auditRows)).not.toContain('7777')
  })
})

describe('overtime worked out from hours', () => {
  it('uses the basic salary, the 225-hour month and the 1.5 rate', async () => {
    await setBasic(wanjiru, '90000')
    const res = await create({ employeeId: wanjiru, period: '2026-10', kind: 'OVERTIME', quantity: '10', overtimeRate: 'NORMAL' })
    expect(res.status).toBe(201)
    expect(res.body.input).toMatchObject({ kind: 'OVERTIME', amount: '6000.00', quantity: '10.00', overtimeRate: 'NORMAL', isTaxable: true })
  })

  it('pays a rest day at double', async () => {
    await setBasic(wanjiru, '90000')
    const res = await create({ employeeId: wanjiru, period: '2026-10', kind: 'OVERTIME', quantity: '5', overtimeRate: 'REST_DAY' })
    expect(res.body.input).toMatchObject({ amount: '4000.00', overtimeRate: 'REST_DAY' })
  })

  it('uses the basic salary in force on the LAST day of the month, so a mid-month raise counts', async () => {
    const basic = (await setBasic(wanjiru, '90000')).body.item.id
    await request(h.app).post(`/employees/${wanjiru}/pay-items/${basic}/revise`).set(await as(hr)).send({ amount: '99000', effectiveFrom: '2026-10-15' })
    const res = await create({ employeeId: wanjiru, period: '2026-10', kind: 'OVERTIME', quantity: '10', overtimeRate: 'NORMAL' })
    expect(res.body.input.amount).toBe('6600.00') // 99000 / 225 = 440 an hour x 1.5 x 10
    const september = await create({ employeeId: wanjiru, period: '2026-09', kind: 'OVERTIME', quantity: '10', overtimeRate: 'NORMAL' })
    expect(september.body.input.amount).toBe('6000.00') // the old salary applied on 30 September
  })

  it('says to set the basic salary first when there is none, but a typed amount still works', async () => {
    const res = await create({ employeeId: wanjiru, period: '2026-10', kind: 'OVERTIME', quantity: '10', overtimeRate: 'NORMAL' })
    expect(res.status).toBe(400)
    expect(res.body.error.details[0]).toMatchObject({ path: 'quantity' })
    expect(res.body.error.details[0].message).toContain('Set the basic salary first, or enter an amount instead')
    expect((await create({ employeeId: wanjiru, period: '2026-10', kind: 'OVERTIME', amount: '2500' })).status).toBe(201)
  })

  it('refuses an amount that rounds to nothing', async () => {
    await setBasic(wanjiru, '0.01')
    const res = await create({ employeeId: wanjiru, period: '2026-10', kind: 'OVERTIME', quantity: '0.01', overtimeRate: 'NORMAL' })
    expect(res.status).toBe(400)
    expect(res.body.error.details[0].message).toBe('That works out to less than one cent')
  })

  it('does not log the hours-derived amount', async () => {
    await setBasic(wanjiru, '90000')
    h.auditRows.length = 0
    await create({ employeeId: wanjiru, period: '2026-10', kind: 'OVERTIME', quantity: '10', overtimeRate: 'NORMAL' })
    expect(JSON.stringify(h.auditRows)).not.toContain('6000')
  })
})

describe('unpaid leave', () => {
  it('takes off a thirtieth of the basic salary for each day, and is never taxable', async () => {
    await setBasic(wanjiru, '90000')
    const res = await create({ employeeId: wanjiru, period: '2026-10', kind: 'UNPAID_LEAVE', quantity: '2.5' })
    expect(res.status).toBe(201)
    expect(res.body.input).toMatchObject({ kind: 'UNPAID_LEAVE', amount: '7500.00', quantity: '2.50', isTaxable: false, overtimeRate: null })
  })

  it('never takes off more than the basic salary', async () => {
    await setBasic(wanjiru, '90000')
    expect((await create({ employeeId: wanjiru, period: '2026-10', kind: 'UNPAID_LEAVE', quantity: '31' })).body.input.amount).toBe('90000.00')
  })

  it('needs a basic salary, with no typed amount to fall back on', async () => {
    const res = await create({ employeeId: wanjiru, period: '2026-10', kind: 'UNPAID_LEAVE', quantity: '1' })
    expect(res.status).toBe(400)
    expect(res.body.error.details[0].message).toContain('Set the basic salary first.')
    expect((await create({ employeeId: wanjiru, period: '2026-10', kind: 'UNPAID_LEAVE', amount: '100' })).status).toBe(400)
  })
})

describe('only for months the person was employed', () => {
  it('refuses a month before they were hired, and allows the month they were hired in', async () => {
    const early = await create(bonus(wanjiru, { period: '2025-12' }))
    expect(early.status).toBe(400)
    expect(early.body.error.details[0]).toEqual({ path: 'period', message: 'Wanjiru Kamau was hired on 2026-01-15, after 2025-12' })
    expect((await create(bonus(wanjiru, { period: '2026-01' }))).status).toBe(201)
  })

  it('refuses a month after they left, and allows the month they left in', async () => {
    await request(h.app).patch(`/employees/${wanjiru}`).set(await as(hr)).send({ status: 'TERMINATED', terminationDate: '2026-06-30' })
    expect((await create(bonus(wanjiru, { period: '2026-06' }))).status).toBe(201)
    const late = await create(bonus(wanjiru, { period: '2026-07' }))
    expect(late.status).toBe(400)
    expect(late.body.error.details[0].message).toBe('Wanjiru Kamau left on 2026-06-30, before 2026-07')
  })
})

describe('listing a month', () => {
  it('shows each employee\'s inputs in a steady order, with exact totals', async () => {
    await setBasic(wanjiru, '90000')
    await create(bonus(amina, { amount: '1000' }))
    await create(bonus(wanjiru, { kind: 'DEDUCTION', description: 'Advance', amount: '2000' }))
    await create({ employeeId: wanjiru, period: '2026-10', kind: 'UNPAID_LEAVE', quantity: '1' })
    await create(bonus(wanjiru, { kind: 'OVERTIME', amount: '3500.50' }))
    await create(bonus(wanjiru, { kind: 'EXTRA_EARNING', description: 'Mileage', amount: '1200', isTaxable: false }))
    await create(bonus(wanjiru, { period: '2026-09' }))

    const res = await list('?period=2026-10')
    expect(res.status).toBe(200)
    expect(res.body.inputs.map((i: { employeeNumber: string; kind: string }) => [i.employeeNumber, i.kind])).toEqual([
      ['EMP-001', 'OVERTIME'], ['EMP-001', 'EXTRA_EARNING'], ['EMP-001', 'UNPAID_LEAVE'], ['EMP-001', 'DEDUCTION'], ['EMP-002', 'BONUS'],
    ])
    expect(res.body.summary).toEqual({
      earnings: '5700.50', taxableEarnings: '4500.50', nonTaxableEarnings: '1200.00', grossReductions: '3000.00', deductions: '2000.00',
    })
  })

  it('can be narrowed to one employee, and is empty for a quiet month', async () => {
    await create(bonus(wanjiru))
    await create(bonus(amina))
    expect((await list(`?period=2026-10&employeeId=${amina}`)).body.inputs).toHaveLength(1)
    const quiet = await list('?period=2026-03')
    expect(quiet.body.inputs).toEqual([])
    expect(quiet.body.summary).toMatchObject({ earnings: '0.00', deductions: '0.00' })
  })

  it('needs a valid month', async () => {
    expect((await list('')).status).toBe(400)
    expect((await list('?period=October')).status).toBe(400)
    expect((await list('?period=2026-10&employeeId=nope')).status).toBe(400)
  })
})

describe('changing an input', () => {
  it('can correct the amount, the description and the taxable flag, and logs only what changed (names, no values)', async () => {
    const id = (await create(bonus(wanjiru, { kind: 'EXTRA_EARNING', description: 'Mileage', amount: '1200' }))).body.input.id
    h.auditRows.length = 0
    const res = await update(id, { amount: '1500.25', description: 'Mileage, October', isTaxable: false })
    expect(res.status).toBe(200)
    expect(res.body.input).toMatchObject({ amount: '1500.25', description: 'Mileage, October', isTaxable: false })
    expect(h.auditRows[0]).toMatchObject({
      action: 'payroll_input.updated',
      metadata: { employeeId: wanjiru, period: '2026-10', kind: 'EXTRA_EARNING', changed: ['description', 'amount', 'isTaxable'] },
    })
    expect(JSON.stringify(h.auditRows)).not.toContain('1500')
  })

  it('writes nothing when nothing really changes', async () => {
    const id = (await create(bonus(wanjiru, { amount: '100' }))).body.input.id
    h.auditRows.length = 0
    expect((await update(id, { amount: '100.00' })).status).toBe(200)
    expect(h.auditRows).toHaveLength(0)
  })

  it('will not remove the description an extra earning or deduction needs', async () => {
    const id = (await create(bonus(wanjiru, { kind: 'DEDUCTION', description: 'Advance' }))).body.input.id
    const res = await update(id, { description: null })
    expect(res.status).toBe(400)
    expect(res.body.error.details[0]).toEqual({ path: 'description', message: 'Say what this is for' })
  })

  it('will not make a deduction or unpaid leave taxable', async () => {
    await setBasic(wanjiru, '90000')
    const deduction = (await create(bonus(wanjiru, { kind: 'DEDUCTION', description: 'Advance' }))).body.input.id
    const leave = (await create({ employeeId: wanjiru, period: '2026-10', kind: 'UNPAID_LEAVE', quantity: '1' })).body.input.id
    for (const id of [deduction, leave]) {
      const res = await update(id, { isTaxable: true })
      expect(res.status).toBe(400)
      expect(res.body.error.details[0].path).toBe('isTaxable')
    }
  })

  it('cannot move an input to another employee, month or kind: those are simply not read', async () => {
    const id = (await create(bonus(wanjiru))).body.input.id
    const res = await update(id, { description: 'x', employeeId: amina, period: '2026-01', kind: 'DEDUCTION', quantity: '9' })
    expect(res.body.input).toMatchObject({ employeeId: wanjiru, period: '2026-10', kind: 'BONUS', quantity: null })
  })

  it('needs something to change', async () => {
    const id = (await create(bonus())).body.input.id
    expect((await update(id, {})).status).toBe(400)
  })
})

describe('deleting an input', () => {
  it('removes it and logs which one, with no amount', async () => {
    const id = (await create(bonus(wanjiru, { amount: '4321.99' }))).body.input.id
    h.auditRows.length = 0
    expect((await remove(id)).status).toBe(204)
    expect((await list('?period=2026-10')).body.inputs).toEqual([])
    expect(h.auditRows[0]).toMatchObject({ action: 'payroll_input.deleted', entityId: id, metadata: { employeeId: wanjiru, period: '2026-10', kind: 'BONUS' } })
    expect(JSON.stringify(h.auditRows)).not.toContain('4321')
  })

  it('says "not found" the second time, and for ids that are not UUIDs', async () => {
    const id = (await create(bonus())).body.input.id
    await remove(id)
    expect((await remove(id)).status).toBe(404)
    expect((await remove('nope')).status).toBe(404)
    expect((await update('nope', { amount: '1' })).status).toBe(404)
  })
})

describe('who may do what', () => {
  it('lets HR, payroll officers and administrators read and write', async () => {
    for (const who of [hr, payroll, admin]) {
      expect((await create(bonus(), who)).status).toBe(201)
      expect((await list('?period=2026-10', who)).status).toBe(200)
    }
  })

  it('keeps approvers and plain employees out completely', async () => {
    const id = (await create(bonus())).body.input.id
    for (const who of [approver, staff]) {
      expect((await list('?period=2026-10', who)).status).toBe(403)
      expect((await create(bonus(), who)).status).toBe(403)
      expect((await update(id, { amount: '1' }, who)).status).toBe(403)
      expect((await remove(id, who)).status).toBe(403)
    }
    expect(h.payrollInputs).toHaveLength(1)
  })

  it('needs a login', async () => {
    expect((await request(h.app).get('/payroll-inputs?period=2026-10')).status).toBe(401)
  })
})

describe('keeping organizations apart', () => {
  it('cannot add an input for another organization\'s employee', async () => {
    const res = await create(bonus(otherOrgEmployee))
    expect(res.status).toBe(404)
    expect(h.payrollInputs).toHaveLength(0)
  })

  it('cannot see, change or delete another organization\'s inputs', async () => {
    const theirs = (await create(bonus(otherOrgEmployee), adminB)).body.input.id
    expect((await list('?period=2026-10')).body.inputs).toEqual([])
    expect((await update(theirs, { amount: '1' })).status).toBe(404)
    expect((await remove(theirs)).status).toBe(404)
    expect(h.payrollInputs).toHaveLength(1)
  })
})