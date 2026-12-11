import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UserRecord } from '../auth/auth.repository.js'
import { ORG_A, ORG_B, createHarness, makeUser } from '../test/harness.js'

let admin: UserRecord, hr: UserRecord, payroll: UserRecord, approver: UserRecord, staff: UserRecord, adminB: UserRecord
let h: ReturnType<typeof createHarness>
let wanjiru: string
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
  wanjiru = (await request(h.app).post('/employees').set(await as(hr)).send(PERSON)).body.employee.id
  otherOrgEmployee = (await request(h.app).post('/employees').set(await as(adminB)).send(PERSON)).body.employee.id
})

const preview = async (query: string, who = payroll, id = wanjiru) => request(h.app).get(`/employees/${id}/payroll${query}`).set(await as(who))
const addPay = async (body: object) => request(h.app).post(`/employees/${wanjiru}/pay-items`).set(await as(hr)).send(body)
const addInput = async (body: object) => request(h.app).post('/payroll-inputs').set(await as(payroll)).send({ employeeId: wanjiru, period: '2026-10', ...body })
const BASIC = (amount: string, effectiveFrom = '2026-01-01') => ({ kind: 'BASIC_SALARY', amount, effectiveFrom })

describe('GET /employees/:id/payroll', () => {
  it('works out the headline example from the pay on file: 100,000 gross, net 70,441.65', async () => {
    await addPay(BASIC('100000'))
    const res = await preview('?period=2026-10')
    expect(res.status).toBe(200)
    expect(res.body.calculation).toMatchObject({
      period: '2026-10', ratesDate: '2026-10-31', grossPay: '100000.00', taxableGross: '100000.00', taxablePay: '89750.00',
      paye: '19308.35', netPay: '70441.65', warnings: [],
    })
    expect(res.body.calculation.statutory.map((l: { amount: string }) => l.amount)).toEqual(['6000.00', '2750.00', '1500.00'])
    expect(res.body.calculation.employer).toEqual({ nssf: '6000.00', housingLevy: '1500.00', total: '7500.00' })
  })

  it('brings in allowances, deductions and the month\'s inputs', async () => {
    await addPay(BASIC('99000'))
    await addPay({ kind: 'ALLOWANCE', name: 'Transport', amount: '5000.50', isTaxable: false, effectiveFrom: '2026-01-01' })
    await addPay({ kind: 'DEDUCTION', name: 'SACCO', amount: '2000', effectiveFrom: '2026-01-01' })
    await addInput({ kind: 'OVERTIME', quantity: '10', overtimeRate: 'NORMAL' }) // 99000 / 225 x 1.5 x 10 = 6,600
    await addInput({ kind: 'UNPAID_LEAVE', quantity: '2.5' }) // 99000 / 30 x 2.5 = 8,250
    const { calculation } = (await preview('?period=2026-10')).body
    expect(calculation.earnings.map((l: { label: string; amount: string }) => [l.label, l.amount])).toEqual([
      ['Basic salary', '99000.00'], ['Transport', '5000.50'], ['Overtime', '6600.00'],
    ])
    expect(calculation.reductions[0]).toMatchObject({ label: 'Unpaid leave', amount: '8250.00' })
    expect(calculation.grossPay).toBe('102350.50') // 99,000 + 5,000.50 + 6,600 - 8,250
    expect(calculation.taxableGross).toBe('97350.00') // the transport allowance is not taxed
    expect(calculation.deductions).toEqual([{ code: 'DEDUCTION', label: 'SACCO', amount: '2000.00' }])
  })

  it('uses only the inputs of the month asked for', async () => {
    await addPay(BASIC('90000'))
    await addInput({ kind: 'BONUS', amount: '5000' })
    await addInput({ kind: 'BONUS', amount: '7000', period: '2026-09' })
    const october = (await preview('?period=2026-10')).body.calculation
    const september = (await preview('?period=2026-09')).body.calculation
    expect(october.grossPay).toBe('95000.00')
    expect(september.grossPay).toBe('97000.00')
  })

  it('uses the pay and the statutory rates of the month: a mid-month raise, and the February NSSF change', async () => {
    const basic = (await addPay(BASIC('90000'))).body.item.id
    await request(h.app).post(`/employees/${wanjiru}/pay-items/${basic}/revise`).set(await as(hr)).send({ amount: '100000', effectiveFrom: '2026-10-15' })
    expect((await preview('?period=2026-09')).body.calculation.grossPay).toBe('90000.00')
    expect((await preview('?period=2026-10')).body.calculation.grossPay).toBe('100000.00')
    expect((await preview('?period=2026-01')).body.calculation.statutory[0].amount).toBe('4320.00') // NSSF limit 72,000 in January
    expect((await preview('?period=2026-03')).body.calculation.statutory[0].amount).toBe('5400.00') // NSSF 6% of 90,000 in March, limit 108,000
  })

  it('says so, with zeros, when there is no basic salary yet', async () => {
    const { calculation } = (await preview('?period=2026-10')).body
    expect(calculation.grossPay).toBe('0.00')
    expect(calculation.netPay).toBe('0.00')
    expect(calculation.warnings).toEqual(['No basic salary applies in 2026-10.'])
  })

  it('refuses a month the person was not employed in, and one before payroll can be worked out', async () => {
    const early = await preview('?period=2025-12')
    expect(early.status).toBe(400)
    expect(early.body.error.details[0].message).toBe('Wanjiru Kamau was hired on 2026-01-15, after 2025-12')
    const old = await preview('?period=2024-12')
    expect(old.status).toBe(400)
    expect(old.body.error.details[0].message).toBe('Payroll can be worked out from 2025-01 onwards, not for 2024-12')
  })

  it('allows the month someone left in, and refuses the one after', async () => {
    await addPay(BASIC('90000'))
    await request(h.app).patch(`/employees/${wanjiru}`).set(await as(hr)).send({ status: 'TERMINATED', terminationDate: '2026-06-30' })
    expect((await preview('?period=2026-06')).status).toBe(200)
    expect((await preview('?period=2026-07')).status).toBe(400)
  })

  it('needs a valid month', async () => {
    expect((await preview('')).status).toBe(400)
    expect((await preview('?period=October')).status).toBe(400)
  })

  it('warns about months beyond the rates last checked', async () => {
    await addPay(BASIC('100000'))
    const { calculation } = (await preview('?period=2027-03')).body
    expect(calculation.warnings[0]).toContain('may have changed since')
  })

  it('is for payroll officers, approvers and administrators: not HR, not plain employees', async () => {
    await addPay(BASIC('100000'))
    for (const who of [payroll, approver, admin]) expect((await preview('?period=2026-10', who)).status).toBe(200)
    for (const who of [hr, staff]) expect((await preview('?period=2026-10', who)).status).toBe(403)
    expect((await request(h.app).get(`/employees/${wanjiru}/payroll?period=2026-10`)).status).toBe(401)
  })

  it('cannot reach another organization\'s employee, or a bad id', async () => {
    expect((await preview('?period=2026-10', payroll, otherOrgEmployee)).status).toBe(404)
    expect((await preview('?period=2026-10', payroll, 'nope')).status).toBe(404)
  })

  it('changes nothing: asking again gives the same answer and writes no audit entries', async () => {
    await addPay(BASIC('100000'))
    h.auditRows.length = 0
    const first = (await preview('?period=2026-10')).body
    const second = (await preview('?period=2026-10')).body
    expect(second).toEqual(first)
    expect(h.auditRows).toHaveLength(0)
  })
})