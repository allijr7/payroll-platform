import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UserRecord } from '../auth/auth.repository.js'
import { ORG_A, ORG_B, createHarness, makeUser, nextId } from '../test/harness.js'

let admin: UserRecord, hr: UserRecord, payroll: UserRecord, approver: UserRecord, approver2: UserRecord, inactiveApprover: UserRecord, annUser: UserRecord, adminB: UserRecord
let h: ReturnType<typeof createHarness>

const as = async (who: UserRecord) => ({ Authorization: await h.bearer(who) })
const post = async (path: string, who: UserRecord, body?: object) => request(h.app).post(path).set(await as(who)).send(body)
const get = async (path: string, who: UserRecord) => request(h.app).get(path).set(await as(who))
const act = (id: string, action: string, who: UserRecord, body?: object) => post(`/payroll-runs/${id}/${action}`, who, body)
const titles = async (who: UserRecord) => (await get('/notifications', who)).body.notifications.map((n: { title: string }) => n.title)

const WAITING = 'Payroll for October 2026 is waiting for your approval'
const READY = 'Payroll for October 2026 is ready to finalize'
const SENT_BACK = 'Payroll for October 2026 was sent back'

let counter = 0
async function addEmployee(number: string) {
  counter++
  const res = await request(h.app).post('/employees').set(await as(hr)).send({
    employeeNumber: number, firstName: 'Person', lastName: 'Test', nationalId: `3141${String(counter).padStart(4, '0')}`,
    kraPin: `A${String(100000000 + counter)}Z`, jobTitle: 'Clerk', hireDate: '2026-01-15',
  })
  return res.body.employee.id as string
}

beforeEach(async () => {
  admin = makeUser(ORG_A, 'ADMIN', 'admin@a.example')
  hr = makeUser(ORG_A, 'HR_OFFICER', 'hr@a.example')
  payroll = makeUser(ORG_A, 'PAYROLL_OFFICER', 'payroll@a.example')
  approver = makeUser(ORG_A, 'APPROVER', 'approver@a.example')
  approver2 = makeUser(ORG_A, 'APPROVER', 'approver2@a.example')
  inactiveApprover = makeUser(ORG_A, 'APPROVER', 'inactive@a.example')
  inactiveApprover.isActive = false
  annUser = makeUser(ORG_A, 'EMPLOYEE', 'ann@a.example')
  adminB = makeUser(ORG_B, 'ADMIN', 'admin@b.example')
  h = createHarness([admin, hr, payroll, approver, approver2, inactiveApprover, annUser, adminB])
  const ann = await addEmployee('EMP-001')
  h.payItems.push({ id: nextId(), organizationId: ORG_A, employeeId: ann, kind: 'BASIC_SALARY', name: 'Basic salary', amount: '100000.00', isTaxable: true, effectiveFrom: '2026-01-01', effectiveTo: null })
})

// A run prepared, calculated and submitted by the given person
async function submitted(by: UserRecord = payroll, period = '2026-10') {
  const id = (await post('/payroll-runs', by, { period })).body.run.id as string
  await act(id, 'calculate', by)
  await act(id, 'submit', by)
  return id
}

describe('a run submitted for approval', () => {
  it('tells every approver and administrator, but not whoever submitted it, nor HR, nor employees, nor a switched-off login', async () => {
    await submitted()
    for (const who of [admin, approver, approver2]) expect(await titles(who)).toEqual([WAITING])
    for (const who of [payroll, hr, annUser]) expect(await titles(who)).toEqual([])
    expect(h.notifications.filter((n) => n.userId === inactiveApprover.id)).toHaveLength(0)
    expect(h.notifications.filter((n) => n.organizationId === ORG_B)).toHaveLength(0)
  })

  it('links to the run, which the approver can open', async () => {
    const id = await submitted()
    const [n] = (await get('/notifications', approver)).body.notifications
    expect(n.href).toBe(`/payroll-runs/${id}`)
    expect((await get(`/payroll-runs/${id}`, approver)).status).toBe(200)
  })

  it('does not tell an administrator about a run they submitted themselves', async () => {
    await submitted(admin)
    expect(await titles(admin)).toEqual([])
    expect(await titles(approver)).toEqual([WAITING])
    expect(await titles(approver2)).toEqual([WAITING])
  })

  it('tells the approvers again when it is submitted a second time after being sent back', async () => {
    const id = await submitted()
    await act(id, 'reject', approver, { reason: 'Please recheck' })
    await act(id, 'calculate', payroll)
    await act(id, 'submit', payroll)
    expect(await titles(approver)).toEqual([WAITING, WAITING])
    expect(await titles(approver2)).toEqual([WAITING, WAITING])
  })
})

describe('a run sent back', () => {
  it('tells whoever prepared and submitted it, but not the approver who sent it back', async () => {
    const id = (await post('/payroll-runs', payroll, { period: '2026-10' })).body.run.id as string
    await act(id, 'calculate', payroll)
    await act(id, 'submit', admin) // an administrator submits what the payroll officer prepared
    await act(id, 'reject', approver, { reason: 'Please recheck' })
    expect(await titles(payroll)).toEqual([SENT_BACK])
    expect(await titles(admin)).toEqual([SENT_BACK])
    expect(await titles(approver)).toEqual([WAITING]) // told about the submission, not about their own sending back
    expect(await titles(hr)).toEqual([])
  })
})

describe('a run approved and ready to finalize', () => {
  it('tells the other people who may finalize, but not the approver who approved it nor whoever prepared it', async () => {
    const id = await submitted()
    await act(id, 'approve', approver)
    expect(await titles(approver2)).toEqual([READY, WAITING])
    expect(await titles(admin)).toEqual([READY, WAITING])
    expect(await titles(approver)).toEqual([WAITING])
    expect(await titles(payroll)).toEqual([])
  })
})

describe('steps nobody is waiting on', () => {
  it('say nothing when a run is only calculated, and nothing more when it is cancelled', async () => {
    const id = (await post('/payroll-runs', payroll, { period: '2026-10' })).body.run.id as string
    await act(id, 'calculate', payroll)
    expect(h.notifications).toHaveLength(0)
    await act(id, 'submit', payroll)
    const afterSubmit = h.notifications.length
    await act(id, 'cancel', payroll, { reason: 'Wrong month' })
    expect(h.notifications).toHaveLength(afterSubmit)
  })
})