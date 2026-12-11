import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UserRecord } from '../auth/auth.repository.js'
import { ORG_A, ORG_B, createHarness, makeUser, nextId } from '../test/harness.js'

let hr: UserRecord, payroll: UserRecord, approver: UserRecord, approver2: UserRecord, annUser: UserRecord, benUser: UserRecord, adminB: UserRecord
let h: ReturnType<typeof createHarness>
let ann: string // has a login
let ben: string // has a login
let cat: string // has no login

const as = async (who: UserRecord) => ({ Authorization: await h.bearer(who) })

let counter = 0
async function addEmployee(number: string) {
  counter++
  const res = await request(h.app).post('/employees').set(await as(hr)).send({
    employeeNumber: number, firstName: 'Person', lastName: 'Test', nationalId: `3141${String(counter).padStart(4, '0')}`,
    kraPin: `A${String(100000000 + counter)}Z`, jobTitle: 'Clerk', hireDate: '2026-01-15',
  })
  return res.body.employee.id as string
}
const setBasic = (employeeId: string, amount: string) =>
  h.payItems.push({ id: nextId(), organizationId: ORG_A, employeeId, kind: 'BASIC_SALARY', name: 'Basic salary', amount, isTaxable: true, effectiveFrom: '2026-01-01', effectiveTo: null })
const link = (employeeId: string, user: UserRecord) => { (h.employees.find((e) => e.id === employeeId) as { userId?: string | null }).userId = user.id }

beforeEach(async () => {
  hr = makeUser(ORG_A, 'HR_OFFICER', 'hr@a.example')
  payroll = makeUser(ORG_A, 'PAYROLL_OFFICER', 'payroll@a.example')
  approver = makeUser(ORG_A, 'APPROVER', 'approver@a.example')
  approver2 = makeUser(ORG_A, 'APPROVER', 'approver2@a.example')
  annUser = makeUser(ORG_A, 'EMPLOYEE', 'ann@a.example')
  benUser = makeUser(ORG_A, 'EMPLOYEE', 'ben@a.example')
  adminB = makeUser(ORG_B, 'ADMIN', 'admin@b.example')
  h = createHarness([hr, payroll, approver, approver2, annUser, benUser, adminB])
  ann = await addEmployee('EMP-001')
  ben = await addEmployee('EMP-002')
  cat = await addEmployee('EMP-003')
  for (const id of [ann, ben, cat]) setBasic(id, '100000.00')
  link(ann, annUser)
  link(ben, benUser)
})

const post = async (path: string, who: UserRecord, body?: object) => request(h.app).post(path).set(await as(who)).send(body)
const get = async (path: string, who: UserRecord) => request(h.app).get(path).set(await as(who))
const act = (id: string, action: string, who: UserRecord, body?: object) => post(`/payroll-runs/${id}/${action}`, who, body)

async function run(period = '2026-10', upTo: 'approved' | 'finalized' = 'finalized') {
  const id = (await post('/payroll-runs', payroll, { period })).body.run.id as string
  await act(id, 'calculate', payroll)
  await act(id, 'submit', payroll)
  await act(id, 'approve', approver)
  if (upTo === 'approved') return id
  await act(id, 'finalize', approver2)
  return id
}

describe('finalizing a run tells people their payslip is ready', () => {
  it('notifies each employee who has a login, and nobody else', async () => {
    await run()
    expect((await get('/notifications', annUser)).body.notifications).toHaveLength(1)
    expect((await get('/notifications', benUser)).body.notifications).toHaveLength(1)
    // Only these two are told their payslip is ready: the third employee has no login, so there is nobody to tell.
    // (The approvers are told about the approval steps, which are counted in the workflow tests.)
    expect(h.notifications.filter((n) => n.kind === 'PAYSLIP_READY')).toHaveLength(2)
  })

  it('says which month, and links to that employee\'s own payslip, which opens', async () => {
    const id = await run()
    const [mine] = (await get('/notifications', annUser)).body.notifications
    expect(mine).toMatchObject({ title: 'Your payslip for October 2026 is ready', href: `/payslips/${id}/${ann}`, readAt: null })
    expect((await get(mine.href, annUser)).status).toBe(200)
    const [bens] = (await get('/notifications', benUser)).body.notifications
    expect(bens.href).toBe(`/payslips/${id}/${ben}`)
    expect((await get(bens.href, annUser)).status).toBe(404) // and Ann cannot open Ben's
  })

  it('sends no payslip notifications before the run is finalized', async () => {
    await run('2026-10', 'approved')
    expect(h.notifications.filter((n) => n.kind === 'PAYSLIP_READY')).toHaveLength(0)
  })

  it('notifies once, even if the run was sent back and finalized later', async () => {
    const id = (await post('/payroll-runs', payroll, { period: '2026-10' })).body.run.id as string
    await act(id, 'calculate', payroll)
    await act(id, 'submit', payroll)
    await act(id, 'reject', approver, { reason: 'Please recheck' })
    await act(id, 'calculate', payroll)
    await act(id, 'submit', payroll)
    await act(id, 'approve', approver)
    await act(id, 'finalize', approver2)
    expect((await get('/notifications', annUser)).body.notifications).toHaveLength(1)
  })

  it('sends no payslip notifications for a run that was cancelled', async () => {
    const id = await run('2026-10', 'approved')
    await act(id, 'cancel', payroll, { reason: 'Wrong figures' })
    expect(h.notifications.filter((n) => n.kind === 'PAYSLIP_READY')).toHaveLength(0)
  })

  it('tells people again for each month, newest first', async () => {
    await run('2026-09')
    await run('2026-10')
    const list = (await get('/notifications', annUser)).body
    expect(list.notifications.map((n: { title: string }) => n.title)).toEqual(['Your payslip for October 2026 is ready', 'Your payslip for September 2026 is ready'])
    expect(list.unreadCount).toBe(2)
  })
})