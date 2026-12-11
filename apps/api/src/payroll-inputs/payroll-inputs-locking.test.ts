import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UserRecord } from '../auth/auth.repository.js'
import { ORG_A, ORG_B, createHarness, makeUser, nextId } from '../test/harness.js'

let admin: UserRecord, hr: UserRecord, payroll: UserRecord, approver: UserRecord, adminB: UserRecord
let h: ReturnType<typeof createHarness>
let ann: string

const as = async (who: UserRecord) => ({ Authorization: await h.bearer(who) })

beforeEach(async () => {
  admin = makeUser(ORG_A, 'ADMIN', 'admin@a.example')
  hr = makeUser(ORG_A, 'HR_OFFICER', 'hr@a.example')
  payroll = makeUser(ORG_A, 'PAYROLL_OFFICER', 'payroll@a.example')
  approver = makeUser(ORG_A, 'APPROVER', 'approver@a.example')
  adminB = makeUser(ORG_B, 'ADMIN', 'admin@b.example')
  h = createHarness([admin, hr, payroll, approver, adminB])
  const res = await request(h.app).post('/employees').set(await as(hr)).send({
    employeeNumber: 'EMP-001', firstName: 'Ann', lastName: 'Test', nationalId: '31415926', kraPin: 'A012345678Z', jobTitle: 'Clerk', hireDate: '2026-01-15',
  })
  ann = res.body.employee.id
  h.payItems.push({ id: nextId(), organizationId: ORG_A, employeeId: ann, kind: 'BASIC_SALARY', name: 'Basic salary', amount: '100000.00', isTaxable: true, effectiveFrom: '2026-01-01', effectiveTo: null })
})

const post = async (path: string, who: UserRecord, body?: object) => request(h.app).post(path).set(await as(who)).send(body)
const act = (id: string, action: string, who: UserRecord, body?: object) => post(`/payroll-runs/${id}/${action}`, who, body)
const addBonus = async (period = '2026-10') => post('/payroll-inputs', payroll, { employeeId: ann, period, kind: 'BONUS', amount: '1000' })
const change = async (id: string) => request(h.app).patch(`/payroll-inputs/${id}`).set(await as(payroll)).send({ amount: '2000' })
const remove = async (id: string) => request(h.app).delete(`/payroll-inputs/${id}`).set(await as(payroll))

// Takes a run to a given step
async function runAt(step: 'DRAFT' | 'CALCULATED' | 'PENDING_APPROVAL' | 'APPROVED' | 'FINALIZED', period = '2026-10', org = payroll) {
  const id = (await post('/payroll-runs', org, { period })).body.run.id as string
  if (step === 'DRAFT') return id
  await act(id, 'calculate', org)
  if (step === 'CALCULATED') return id
  await act(id, 'submit', org)
  if (step === 'PENDING_APPROVAL') return id
  await act(id, 'approve', approver)
  if (step === 'APPROVED') return id
  await act(id, 'finalize', approver)
  return id
}

describe('payroll inputs and the month\'s payroll run', () => {
  it('stay open with no run, with a draft, and with a calculated run (the run is simply calculated again)', async () => {
    expect((await addBonus()).status).toBe(201)
    await runAt('DRAFT')
    expect((await addBonus()).status).toBe(201)
    const id = (await addBonus()).body.input.id
    expect((await change(id)).status).toBe(200)
    expect((await remove(id)).status).toBe(204)
  })

  it('stay open while the run is calculated', async () => {
    await runAt('CALCULATED')
    const res = await addBonus()
    expect(res.status).toBe(201)
    expect((await change(res.body.input.id)).status).toBe(200)
    expect((await remove(res.body.input.id)).status).toBe(204)
  })

  it.each(['PENDING_APPROVAL', 'APPROVED', 'FINALIZED'] as const)('are locked once the run is %s: no adding, changing or deleting', async (step) => {
    const existing = (await addBonus()).body.input.id // added while the month was still open
    await runAt(step)
    const add = await addBonus()
    expect(add.status).toBe(409)
    expect(add.body.error.message).toBe('Payroll for 2026-10 has been submitted for approval, so its inputs are locked. Ask for the payroll run to be sent back or cancelled first.')
    expect((await change(existing)).status).toBe(409)
    expect((await remove(existing)).status).toBe(409)
    expect(h.payrollInputs).toHaveLength(1)
    expect(h.payrollInputs[0]!.amount).toBe('1000.00')
  })

  it('open up again when the run is sent back', async () => {
    const existing = (await addBonus()).body.input.id
    const id = await runAt('PENDING_APPROVAL')
    expect((await change(existing)).status).toBe(409)
    await act(id, 'reject', approver, { reason: 'Please recheck the bonus' })
    expect((await change(existing)).status).toBe(200)
    expect((await remove(existing)).status).toBe(204)
  })

  it('open up again when the run is cancelled', async () => {
    const id = await runAt('APPROVED')
    expect((await addBonus()).status).toBe(409)
    await act(id, 'cancel', payroll, { reason: 'Wrong figures' })
    expect((await addBonus()).status).toBe(201)
  })

  it('are only locked for the month of the run, not for other months', async () => {
    await runAt('PENDING_APPROVAL', '2026-10')
    expect((await addBonus('2026-09')).status).toBe(201)
  })

  it('are not locked by another organization\'s run for the same month', async () => {
    await runAt('PENDING_APPROVAL', '2026-10', adminB)
    expect((await addBonus()).status).toBe(201)
  })
})