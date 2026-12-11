import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UserRecord } from '../auth/auth.repository.js'
import { ORG_A, ORG_B, createHarness, makeUser } from '../test/harness.js'

let admin: UserRecord, hr: UserRecord, payroll: UserRecord, approver: UserRecord, staff: UserRecord, adminB: UserRecord
let h: ReturnType<typeof createHarness>
let employeeId: string
let otherOrgEmployeeId: string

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

const url = (id = employeeId) => `/employees/${id}/pay-items`
const list = async (who = hr, id = employeeId, query = '') => request(h.app).get(`${url(id)}${query}`).set(await as(who))
const create = async (body: object, who = hr, id = employeeId) => request(h.app).post(url(id)).set(await as(who)).send(body)
const revise = async (itemId: string, body: object, who = hr, id = employeeId) =>
  request(h.app).post(`${url(id)}/${itemId}/revise`).set(await as(who)).send(body)
const end = async (itemId: string, body: object, who = hr, id = employeeId) =>
  request(h.app).patch(`${url(id)}/${itemId}`).set(await as(who)).send(body)

const BASIC = { kind: 'BASIC_SALARY', amount: '85000', effectiveFrom: '2026-01-01' }
const HOUSE = { kind: 'ALLOWANCE', name: 'House allowance', amount: '15000', effectiveFrom: '2026-01-01' }
const TRANSPORT = { kind: 'ALLOWANCE', name: 'Transport', amount: '5000.50', isTaxable: false, effectiveFrom: '2026-01-01' }
const SACCO = { kind: 'DEDUCTION', name: 'SACCO', amount: '2000', effectiveFrom: '2026-01-01', effectiveTo: '2026-12-31' }

describe('adding pay items', () => {
  it('stores basic salary with its reserved name and the amount as exact text', async () => {
    const res = await create({ ...BASIC, name: 'whatever', amount: 85000.5 })
    expect(res.status).toBe(201)
    expect(res.body.item).toMatchObject({
      employeeId, kind: 'BASIC_SALARY', name: 'Basic salary', amount: '85000.50', isTaxable: true,
      effectiveFrom: '2026-01-01', effectiveTo: null, status: 'ACTIVE',
    })
  })

  it('makes allowances taxable by default and deductions never taxable', async () => {
    expect((await create(HOUSE)).body.item.isTaxable).toBe(true)
    expect((await create(TRANSPORT)).body.item.isTaxable).toBe(false)
    expect((await create({ ...SACCO, isTaxable: true })).body.item.isTaxable).toBe(false)
  })

  it('works out each item\'s status from today (2026-10-15)', async () => {
    expect((await create(SACCO)).body.item.status).toBe('ACTIVE')
    expect((await create({ ...HOUSE, name: 'Old', effectiveTo: '2026-03-31' })).body.item.status).toBe('ENDED')
    expect((await create({ ...HOUSE, name: 'Future', effectiveFrom: '2026-12-01' })).body.item.status).toBe('UPCOMING')
  })

  it.each([
    ['a zero amount', { ...HOUSE, amount: '0' }, 'amount'],
    ['a negative amount', { ...HOUSE, amount: '-100' }, 'amount'],
    ['three decimals', { ...HOUSE, amount: '100.123' }, 'amount'],
    ['floating-point leftovers', { ...HOUSE, amount: 0.1 + 0.2 }, 'amount'],
    ['a missing name on an allowance', { ...HOUSE, name: undefined }, 'name'],
    ['the reserved name on an allowance', { ...HOUSE, name: 'BASIC SALARY' }, 'name'],
    ['an unknown kind', { ...HOUSE, kind: 'BONUS' }, 'kind'],
    ['a badly formatted date', { ...HOUSE, effectiveFrom: '01/01/2026' }, 'effectiveFrom'],
    ['an end before the start', { ...HOUSE, effectiveTo: '2025-12-31' }, 'effectiveTo'],
  ])('rejects %s, pointing at the right field', async (_label, body, field) => {
    const res = await create(body)
    expect(res.status).toBe(400)
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toContain(field)
    expect(h.payItems).toHaveLength(0)
  })

  it('logs the addition without any amount', async () => {
    const res = await create({ ...BASIC, amount: '85000.50' })
    expect(h.auditRows).toHaveLength(1)
    expect(h.auditRows[0]).toMatchObject({
      action: 'pay_item.created',
      entityType: 'PayItem',
      entityId: res.body.item.id,
      actorUserId: hr.id,
      metadata: { employeeId, kind: 'BASIC_SALARY', name: 'Basic salary', effectiveFrom: '2026-01-01', effectiveTo: null },
    })
    expect(JSON.stringify(h.auditRows)).not.toContain('85000')
  })
})

describe('the same item never applies twice on the same day', () => {
  it('refuses a second basic salary that overlaps the first, with advice on what to do', async () => {
    await create(BASIC)
    const res = await create({ ...BASIC, amount: '90000', effectiveFrom: '2026-07-01' })
    expect(res.status).toBe(409)
    expect(res.body.error.message).toContain('"Basic salary"')
    expect(res.body.error.message).toContain('Change amount')
    expect(h.payItems).toHaveLength(1)
  })

  it('compares names ignoring letter case', async () => {
    await create(HOUSE)
    expect((await create({ ...HOUSE, name: 'HOUSE ALLOWANCE', effectiveFrom: '2026-06-01' })).status).toBe(409)
  })

  it('allows different items at the same time, and the same item back to back', async () => {
    await create(HOUSE)
    expect((await create(TRANSPORT)).status).toBe(201)
    await create({ ...SACCO, effectiveTo: '2026-06-30' })
    expect((await create({ ...SACCO, amount: '3000', effectiveFrom: '2026-07-01' })).status).toBe(201)
  })

  it('does not let an allowance borrow a deduction\'s name either', async () => {
    await create(SACCO)
    expect((await create({ ...HOUSE, name: 'sacco', effectiveFrom: '2026-02-01', effectiveTo: '2026-03-01' })).status).toBe(409)
  })
})

describe('listing pay and working out pay on a day', () => {
  it('shows the items grouped basic, allowances, deductions, with this month\'s pay worked out', async () => {
    await create(SACCO)
    await create(TRANSPORT)
    await create(HOUSE)
    await create(BASIC)
    const res = await list()
    expect(res.status).toBe(200)
    expect(res.body.items.map((i: { name: string }) => i.name)).toEqual(['Basic salary', 'House allowance', 'Transport', 'SACCO'])
    expect(res.body.pay).toEqual({
      date: '2026-10-15',
      basicSalary: '85000.00',
      allowances: [
        { name: 'House allowance', amount: '15000.00', isTaxable: true },
        { name: 'Transport', amount: '5000.50', isTaxable: false },
      ],
      deductions: [{ name: 'SACCO', amount: '2000.00', isTaxable: false }],
      grossPay: '105000.50',
      taxableGross: '100000.00',
      totalDeductions: '2000.00',
    })
  })

  it('can work out pay for any other day', async () => {
    await create(BASIC)
    await create({ ...SACCO, effectiveFrom: '2026-03-01' })
    expect((await list(hr, employeeId, '?on=2026-02-28')).body.pay.totalDeductions).toBe('0.00')
    expect((await list(hr, employeeId, '?on=2026-03-01')).body.pay.totalDeductions).toBe('2000.00')
    expect((await list(hr, employeeId, '?on=2025-06-01')).body.pay.basicSalary).toBeNull()
  })

  it('rejects a badly formatted day', async () => {
    expect((await list(hr, employeeId, '?on=tomorrow')).status).toBe(400)
  })

  it('is empty for an employee with no pay items yet', async () => {
    const res = await list()
    expect(res.body.items).toEqual([])
    expect(res.body.pay).toMatchObject({ basicSalary: null, grossPay: '0.00' })
  })
})

describe('changing an amount (a raise)', () => {
  const setup = async () => (await create(BASIC)).body.item.id as string

  it('ends the old amount the day before and starts the new one', async () => {
    const id = await setup()
    const res = await revise(id, { amount: '95000', effectiveFrom: '2026-07-01' })
    expect(res.status).toBe(200)
    expect(res.body.previous).toMatchObject({ id, amount: '85000.00', effectiveFrom: '2026-01-01', effectiveTo: '2026-06-30', status: 'ENDED' })
    expect(res.body.current).toMatchObject({ name: 'Basic salary', amount: '95000.00', effectiveFrom: '2026-07-01', effectiveTo: null, status: 'ACTIVE' })
    expect(res.body.current.id).not.toBe(id)
  })

  it('keeps the history true: pay on each side of the change day is right', async () => {
    const id = await setup()
    await revise(id, { amount: '95000', effectiveFrom: '2026-07-01' })
    expect((await list(hr, employeeId, '?on=2026-06-30')).body.pay.basicSalary).toBe('85000.00')
    expect((await list(hr, employeeId, '?on=2026-07-01')).body.pay.basicSalary).toBe('95000.00')
    expect((await list()).body.items.map((i: { amount: string }) => i.amount)).toEqual(['95000.00', '85000.00']) // newest first
  })

  it('keeps the item\'s name and taxable setting, and works for allowances and deductions too', async () => {
    const id = (await create(TRANSPORT)).body.item.id
    const res = await revise(id, { amount: '6000', effectiveFrom: '2026-09-01' })
    expect(res.body.current).toMatchObject({ kind: 'ALLOWANCE', name: 'Transport', isTaxable: false, amount: '6000.00' })
  })

  it('can chain several raises', async () => {
    let id = await setup()
    id = (await revise(id, { amount: '90000', effectiveFrom: '2026-04-01' })).body.current.id
    id = (await revise(id, { amount: '95000', effectiveFrom: '2026-08-01' })).body.current.id
    const history = (await list()).body.items.map((i: { amount: string; effectiveFrom: string; effectiveTo: string | null }) => [i.amount, i.effectiveFrom, i.effectiveTo])
    expect(history).toEqual([
      ['95000.00', '2026-08-01', null],
      ['90000.00', '2026-04-01', '2026-07-31'],
      ['85000.00', '2026-01-01', '2026-03-31'],
    ])
  })

  it('allows a back-dated raise (back pay happens)', async () => {
    const id = await setup()
    expect((await revise(id, { amount: '95000', effectiveFrom: '2026-02-01' })).status).toBe(200)
  })

  it('refuses a change that is not after the current amount began, or that changes nothing', async () => {
    const id = await setup()
    const same = await revise(id, { amount: '95000', effectiveFrom: '2026-01-01' })
    expect(same.status).toBe(400)
    expect(same.body.error.details[0].path).toBe('effectiveFrom')
    const unchanged = await revise(id, { amount: '85000.00', effectiveFrom: '2026-07-01' })
    expect(unchanged.status).toBe(400)
    expect(unchanged.body.error.details[0]).toEqual({ path: 'amount', message: 'That is already the current amount' })
    expect(h.payItems).toHaveLength(1)
  })

  it('refuses to change an item that has already ended', async () => {
    const id = (await create(SACCO)).body.item.id
    const res = await revise(id, { amount: '3000', effectiveFrom: '2026-06-01' })
    expect(res.status).toBe(409)
    expect(res.body.error.message).toContain('ended on 2026-12-31')
  })

  it('logs which item changed and from when, but never an amount', async () => {
    const id = await setup()
    h.auditRows.length = 0
    const res = await revise(id, { amount: '95000.75', effectiveFrom: '2026-07-01' })
    expect(h.auditRows).toHaveLength(1)
    expect(h.auditRows[0]).toMatchObject({
      action: 'pay_item.revised',
      entityId: res.body.current.id,
      metadata: { employeeId, kind: 'BASIC_SALARY', name: 'Basic salary', effectiveFrom: '2026-07-01', replaced: id },
    })
    const log = JSON.stringify(h.auditRows)
    expect(log).not.toContain('95000')
    expect(log).not.toContain('85000')
  })

  it('validates the new amount and date', async () => {
    const id = await setup()
    expect((await revise(id, { amount: '0', effectiveFrom: '2026-07-01' })).status).toBe(400)
    expect((await revise(id, { amount: '95000' })).status).toBe(400)
    expect((await revise(id, { effectiveFrom: '2026-07-01' })).status).toBe(400)
  })
})

describe('ending an item', () => {
  it('gives an open-ended item an end date, and logs the dates', async () => {
    const id = (await create(HOUSE)).body.item.id
    h.auditRows.length = 0
    const res = await end(id, { effectiveTo: '2026-11-30' })
    expect(res.status).toBe(200)
    expect(res.body.item).toMatchObject({ effectiveTo: '2026-11-30', status: 'ACTIVE' })
    expect(h.auditRows[0]).toMatchObject({ action: 'pay_item.ended', metadata: { employeeId, name: 'House allowance', effectiveTo: { from: null, to: '2026-11-30' } } })
    expect(JSON.stringify(h.auditRows)).not.toContain('15000')
  })

  it('stops counting the item from the day after its end date', async () => {
    const id = (await create(HOUSE)).body.item.id
    await end(id, { effectiveTo: '2026-11-30' })
    expect((await list(hr, employeeId, '?on=2026-11-30')).body.pay.allowances).toHaveLength(1)
    expect((await list(hr, employeeId, '?on=2026-12-01')).body.pay.allowances).toHaveLength(0)
  })

  it('refuses an end date before the item starts', async () => {
    const id = (await create(HOUSE)).body.item.id
    expect((await end(id, { effectiveTo: '2025-12-31' })).status).toBe(400)
  })

  it('can take the end date off again, unless something else now uses those days', async () => {
    const first = (await create({ ...HOUSE, effectiveTo: '2026-06-30' })).body.item.id
    expect((await end(first, { effectiveTo: null })).status).toBe(200) // nothing else is called that
    await end(first, { effectiveTo: '2026-06-30' })
    await create({ ...HOUSE, amount: '20000', effectiveFrom: '2026-07-01' })
    expect((await end(first, { effectiveTo: null })).status).toBe(409) // would now run into the newer one
  })

  it('writes nothing when nothing really changes', async () => {
    const id = (await create(HOUSE)).body.item.id
    h.auditRows.length = 0
    expect((await end(id, { effectiveTo: null })).status).toBe(200)
    expect(h.auditRows).toHaveLength(0)
  })

  it('needs an end date or null', async () => {
    const id = (await create(HOUSE)).body.item.id
    expect((await end(id, {})).status).toBe(400)
  })
})

describe('who may see and change pay', () => {
  it('lets HR and administrators change it', async () => {
    expect((await create(BASIC, admin)).status).toBe(201)
    expect((await create(HOUSE, hr)).status).toBe(201)
  })

  it('lets payroll officers and approvers see pay but not change it', async () => {
    const id = (await create(BASIC)).body.item.id
    for (const who of [payroll, approver]) {
      expect((await list(who)).status).toBe(200)
      expect((await create(HOUSE, who)).status).toBe(403)
      expect((await revise(id, { amount: '95000', effectiveFrom: '2026-07-01' }, who)).status).toBe(403)
      expect((await end(id, { effectiveTo: '2026-12-31' }, who)).status).toBe(403)
    }
  })

  it('keeps pay completely hidden from plain employees', async () => {
    const id = (await create(BASIC)).body.item.id
    expect((await list(staff)).status).toBe(403)
    expect((await create(HOUSE, staff)).status).toBe(403)
    expect((await revise(id, { amount: '95000', effectiveFrom: '2026-07-01' }, staff)).status).toBe(403)
  })

  it('needs a login', async () => {
    expect((await request(h.app).get(url())).status).toBe(401)
    expect((await request(h.app).post(url()).send(BASIC)).status).toBe(401)
  })
})

describe('keeping organizations and employees apart', () => {
  it('cannot see or add pay for another organization\'s employee', async () => {
    expect((await list(hr, otherOrgEmployeeId)).status).toBe(404)
    expect((await create(BASIC, hr, otherOrgEmployeeId)).status).toBe(404)
  })

  it('cannot reach an item through the wrong employee or organization', async () => {
    const mine = (await create(BASIC)).body.item.id
    const other = (await request(h.app).post('/employees').set(await as(hr)).send({ ...PERSON, employeeNumber: 'EMP-002', nationalId: '27182818', kraPin: 'A023456789Y' })).body.employee.id
    expect((await revise(mine, { amount: '95000', effectiveFrom: '2026-07-01' }, hr, other)).status).toBe(404)
    expect((await end(mine, { effectiveTo: '2026-12-31' }, adminB, otherOrgEmployeeId)).status).toBe(404)
    expect(h.payItems[0]!.effectiveTo).toBeNull()
  })

  it('treats ids that are not UUIDs as "not found"', async () => {
    expect((await list(hr, 'nope')).status).toBe(404)
    expect((await revise('nope', { amount: '95000', effectiveFrom: '2026-07-01' })).status).toBe(404)
  })
})