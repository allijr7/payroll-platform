import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UserRecord } from '../auth/auth.repository.js'
import { ORG_A, ORG_B, createHarness, makeUser, nextId } from '../test/harness.js'

let admin: UserRecord, hr: UserRecord, payroll: UserRecord, approver: UserRecord, approver2: UserRecord, staff: UserRecord, adminB: UserRecord
let h: ReturnType<typeof createHarness>
let ann: string // EMP-001, basic 100,000
let ben: string // EMP-002, basic 50,000

const as = async (who: UserRecord) => ({ Authorization: await h.bearer(who) })

let counter = 0
async function addEmployee(who: UserRecord, number: string, hire = '2026-01-15', leave?: string) {
  counter++
  const res = await request(h.app).post('/employees').set(await as(who)).send({
    employeeNumber: number, firstName: 'Person', lastName: 'Test', nationalId: `3141${String(counter).padStart(4, '0')}`,
    kraPin: `A${String(100000000 + counter)}Z`, jobTitle: 'Clerk', hireDate: hire,
  })
  const id = res.body.employee.id as string
  if (leave) await request(h.app).patch(`/employees/${id}`).set(await as(who)).send({ status: 'TERMINATED', terminationDate: leave })
  return id
}
const setBasic = (employeeId: string, amount: string, organizationId = ORG_A) =>
  h.payItems.push({ id: nextId(), organizationId, employeeId, kind: 'BASIC_SALARY', name: 'Basic salary', amount, isTaxable: true, effectiveFrom: '2026-01-01', effectiveTo: null })
const addInput = (employeeId: string, kind: 'BONUS' | 'OVERTIME', amount: string, period = '2026-10') =>
  h.payrollInputs.push({
    id: nextId(), organizationId: ORG_A, employeeId, employeeNumber: 'x', employeeName: 'x', period, kind, description: null, amount, isTaxable: true, quantity: null, overtimeRate: null,
  })

beforeEach(async () => {
  admin = makeUser(ORG_A, 'ADMIN', 'admin@a.example')
  hr = makeUser(ORG_A, 'HR_OFFICER', 'hr@a.example')
  payroll = makeUser(ORG_A, 'PAYROLL_OFFICER', 'payroll@a.example')
  approver = makeUser(ORG_A, 'APPROVER', 'approver@a.example')
  approver2 = makeUser(ORG_A, 'APPROVER', 'approver2@a.example')
  staff = makeUser(ORG_A, 'EMPLOYEE', 'staff@a.example')
  adminB = makeUser(ORG_B, 'ADMIN', 'admin@b.example')
  h = createHarness([admin, hr, payroll, approver, approver2, staff, adminB])
  ann = await addEmployee(hr, 'EMP-001')
  ben = await addEmployee(hr, 'EMP-002')
  setBasic(ann, '100000.00')
  setBasic(ben, '50000.00')
  h.auditRows.length = 0
})

const post = async (path: string, who: UserRecord, body?: object) => request(h.app).post(path).set(await as(who)).send(body)
const get = async (path: string, who: UserRecord) => request(h.app).get(path).set(await as(who))
const start = async (period = '2026-10', who = payroll) => (await post('/payroll-runs', who, { period })).body.run?.id as string
const act = (id: string, action: string, who: UserRecord, body?: object) => post(`/payroll-runs/${id}/${action}`, who, body)
const calculated = async (period = '2026-10') => {
  const id = await start(period)
  await act(id, 'calculate', payroll)
  return id
}
const submitted = async (period = '2026-10') => {
  const id = await calculated(period)
  await act(id, 'submit', payroll)
  return id
}
const approved = async (period = '2026-10') => {
  const id = await submitted(period)
  await act(id, 'approve', approver)
  return id
}
const statusOf = async (id: string) => (await get(`/payroll-runs/${id}`, admin)).body.run.status

describe('starting a run', () => {
  it('starts a draft for the month, prepared by whoever started it', async () => {
    const res = await post('/payroll-runs', payroll, { period: '2026-10' })
    expect(res.status).toBe(201)
    expect(res.body.run).toMatchObject({
      period: '2026-10', status: 'DRAFT', preparedBy: { id: payroll.id, email: 'payroll@a.example' },
      submittedBy: null, approvedBy: null, finalizedBy: null, cancelledBy: null, reason: null,
      totals: { employeeCount: 0, errorCount: 0, totalGross: '0.00', totalNet: '0.00' },
    })
  })

  it('cannot be told who prepared it or what step it is on', async () => {
    const res = await post('/payroll-runs', payroll, { period: '2026-10', status: 'FINALIZED', preparedById: admin.id })
    expect(res.body.run).toMatchObject({ status: 'DRAFT', preparedBy: { id: payroll.id } })
  })

  it('logs the start by month only', async () => {
    const id = await start()
    expect(h.auditRows).toHaveLength(1)
    expect(h.auditRows[0]).toMatchObject({ action: 'payroll_run.created', entityType: 'PayrollRun', entityId: id, actorUserId: payroll.id, metadata: { period: '2026-10' } })
  })

  it('holds the month: only one live run at a time, and it says what the other one is', async () => {
    await start()
    const again = await post('/payroll-runs', payroll, { period: '2026-10' })
    expect(again.status).toBe(409)
    expect(again.body.error.message).toBe('There is already a draft payroll run for 2026-10. Cancel it first if you need to start again.')
  })

  it('gives the month back when a run is cancelled', async () => {
    const id = await start()
    await act(id, 'cancel', payroll, { reason: 'Wrong month' })
    expect((await post('/payroll-runs', payroll, { period: '2026-10' })).status).toBe(201)
  })

  it('lets another organization run payroll for the same month', async () => {
    await start()
    expect((await post('/payroll-runs', adminB, { period: '2026-10' })).status).toBe(201)
  })

  it('refuses a month that has not begun, and one the engine does not cover', async () => {
    const future = await post('/payroll-runs', payroll, { period: '2026-11' })
    expect(future.status).toBe(400)
    expect(future.body.error.details[0].message).toBe('Payroll for 2026-11 cannot be started before that month has begun')
    const old = await post('/payroll-runs', payroll, { period: '2024-12' })
    expect(old.body.error.details[0].message).toBe('Payroll can be worked out from 2025-01 onwards, not for 2024-12')
    expect((await post('/payroll-runs', payroll, { period: 'October' })).status).toBe(400)
    expect((await post('/payroll-runs', payroll, {})).status).toBe(400)
  })
})

describe('calculating a run', () => {
  it('works out everyone employed in the month and adds up the run exactly', async () => {
    const id = await start()
    const res = await act(id, 'calculate', payroll)
    expect(res.status).toBe(200)
    expect(res.body.run.status).toBe('CALCULATED')
    expect(res.body.run.calculatedAt).toBeTruthy()
    expect(res.body.run.totals).toEqual({
      employeeCount: 2, errorCount: 0, warningCount: 0,
      totalGross: '150000.00', totalNet: '109470.80', totalPaye: '25154.20', totalEmployerCost: '11250.00',
    })
    const lines = (await get(`/payroll-runs/${id}`, payroll)).body.lines
    expect(lines.map((l: { employeeNumber: string; netPay: string; paye: string }) => [l.employeeNumber, l.netPay, l.paye])).toEqual([
      ['EMP-001', '70441.65', '19308.35'],
      ['EMP-002', '39029.15', '5845.85'],
    ])
  })

  it('includes people who joined or left during the month, and leaves out everyone else', async () => {
    const joiner = await addEmployee(hr, 'EMP-010', '2026-10-20')
    const leaver = await addEmployee(hr, 'EMP-011', '2026-01-15', '2026-10-05')
    const later = await addEmployee(hr, 'EMP-012', '2026-11-01')
    const gone = await addEmployee(hr, 'EMP-013', '2026-01-15', '2026-09-30')
    for (const e of [joiner, leaver, later, gone]) setBasic(e, '40000.00')
    const id = await calculated()
    const numbers = (await get(`/payroll-runs/${id}`, payroll)).body.lines.map((l: { employeeNumber: string }) => l.employeeNumber)
    expect(numbers).toEqual(['EMP-001', 'EMP-002', 'EMP-010', 'EMP-011'])
  })

  it('does not mix in another organization\'s employees', async () => {
    const other = await addEmployee(adminB, 'EMP-001')
    setBasic(other, '80000.00', ORG_B)
    const id = await calculated()
    expect((await get(`/payroll-runs/${id}`, payroll)).body.lines).toHaveLength(2)
  })

  it('brings in the month\'s payroll inputs', async () => {
    addInput(ann, 'BONUS', '5000.00')
    addInput(ann, 'BONUS', '7000.00', '2026-09') // a different month
    const id = await calculated()
    const line = (await get(`/payroll-runs/${id}/lines/${ann}`, payroll)).body.line
    expect(line.grossPay).toBe('105000.00')
  })

  it('flags an employee with no basic salary as an error on the run', async () => {
    const newcomer = await addEmployee(hr, 'EMP-020')
    const id = await calculated()
    const { run, lines } = (await get(`/payroll-runs/${id}`, payroll)).body
    expect(run.totals).toMatchObject({ employeeCount: 3, errorCount: 1 })
    const line = lines.find((l: { employeeId: string }) => l.employeeId === newcomer)
    expect(line.errorCount).toBe(1)
    expect(line.issues).toEqual([{ code: 'NO_BASIC_SALARY', severity: 'ERROR', message: 'No basic salary applies in 2026-10.' }])
  })

  it('keeps the whole calculation of each employee, as it was worked out', async () => {
    const id = await calculated()
    const { line } = (await get(`/payroll-runs/${id}/lines/${ann}`, payroll)).body
    expect(line.calculation).toMatchObject({ period: '2026-10', grossPay: '100000.00', taxablePay: '89750.00', paye: '19308.35', netPay: '70441.65' })
    expect(line.calculation.statutory.map((l: { amount: string }) => l.amount)).toEqual(['6000.00', '2750.00', '1500.00'])
  })

  it('can be calculated again, replacing the lines and picking up changes', async () => {
    const id = await calculated()
    addInput(ann, 'BONUS', '5000.00')
    const again = await act(id, 'calculate', payroll)
    expect(again.status).toBe(200)
    const { run, lines } = (await get(`/payroll-runs/${id}`, payroll)).body
    expect(lines).toHaveLength(2) // replaced, not added to
    expect(run.totals.totalGross).toBe('155000.00')
  })

  it('works for a month nobody was employed in, with nothing in it', async () => {
    const id = await start('2025-03')
    const res = await act(id, 'calculate', payroll)
    expect(res.body.run.totals.employeeCount).toBe(0)
  })

  it('is only allowed while the run is a draft or calculated', async () => {
    const id = await submitted()
    const res = await act(id, 'calculate', payroll)
    expect(res.status).toBe(409)
    expect(res.body.error.message).toBe('This payroll run is waiting for approval, so it cannot be calculated.')
  })

  it('logs how many people were worked out, never an amount', async () => {
    const id = await start()
    h.auditRows.length = 0
    await act(id, 'calculate', payroll)
    expect(h.auditRows[0]).toMatchObject({
      action: 'payroll_run.calculated', entityId: id,
      metadata: { period: '2026-10', employees: 2, employeesWithErrors: 0, employeesWithWarnings: 0 },
    })
    expect(JSON.stringify(h.auditRows)).not.toMatch(/100000|70441|150000/)
  })
})

describe('reading runs', () => {
  it('lists runs newest month first, and can filter by status and month', async () => {
    const june = await calculated('2026-06')
    await start('2026-10')
    await act(june, 'cancel', payroll, { reason: 'Test' })
    expect((await get('/payroll-runs', payroll)).body.runs.map((r: { period: string }) => r.period)).toEqual(['2026-10', '2026-06'])
    expect((await get('/payroll-runs?status=CANCELLED', payroll)).body.runs).toHaveLength(1)
    expect((await get('/payroll-runs?period=2026-10', payroll)).body.runs).toHaveLength(1)
    expect((await get('/payroll-runs?status=DONE', payroll)).status).toBe(400)
  })

  it('says "not found" for an unknown run, a bad id, an employee not in the run, or another organization\'s run', async () => {
    const id = await calculated()
    expect((await get(`/payroll-runs/${nextId()}`, payroll)).status).toBe(404)
    expect((await get('/payroll-runs/nope', payroll)).status).toBe(404)
    expect((await get(`/payroll-runs/${id}/lines/${nextId()}`, payroll)).status).toBe(404)
    expect((await get(`/payroll-runs/${id}`, adminB)).status).toBe(404)
    expect((await act(id, 'cancel', adminB, { reason: 'Sneaky' })).status).toBe(404)
  })
})

describe('submitting a run', () => {
  it('moves a calculated run to waiting for approval, and says who submitted it', async () => {
    const id = await calculated()
    const res = await act(id, 'submit', payroll)
    expect(res.status).toBe(200)
    expect(res.body.run).toMatchObject({ status: 'PENDING_APPROVAL', submittedBy: { id: payroll.id } })
    expect(res.body.run.submittedAt).toBeTruthy()
  })

  it('needs a calculation first', async () => {
    const id = await start()
    const res = await act(id, 'submit', payroll)
    expect(res.status).toBe(409)
    expect(res.body.error.message).toBe('This payroll run is draft, so it cannot be submitted.')
  })

  it('will not submit a run with errors, and says how many people need fixing', async () => {
    await addEmployee(hr, 'EMP-020')
    const id = await calculated()
    const res = await act(id, 'submit', payroll)
    expect(res.status).toBe(409)
    expect(res.body.error.message).toBe('1 employee has errors that must be fixed before this run can be submitted. Fix them, then calculate the run again.')
    expect(await statusOf(id)).toBe('CALCULATED')
  })

  it('will not submit a run with nobody in it', async () => {
    const id = await calculated('2025-03')
    const res = await act(id, 'submit', payroll)
    expect(res.status).toBe(409)
    expect(res.body.error.message).toBe('Nobody was employed in 2025-03, so there is nothing to submit.')
  })

  it('notices when pay or inputs changed after the calculation, and names who', async () => {
    const id = await calculated()
    addInput(ben, 'BONUS', '1000.00')
    const res = await act(id, 'submit', payroll)
    expect(res.status).toBe(409)
    expect(res.body.error.message).toBe('Pay or payroll inputs have changed since this run was calculated (EMP-002). Calculate the run again.')
    expect((await act(id, 'calculate', payroll)).status).toBe(200)
    expect((await act(id, 'submit', payroll)).status).toBe(200)
  })

  it('notices someone joining the month after the calculation', async () => {
    const id = await calculated()
    const late = await addEmployee(hr, 'EMP-030', '2026-10-25')
    setBasic(late, '30000.00')
    const res = await act(id, 'submit', payroll)
    expect(res.status).toBe(409)
    expect(res.body.error.message).toContain('(EMP-030)')
  })

  it('logs the submission by month only', async () => {
    const id = await calculated()
    h.auditRows.length = 0
    await act(id, 'submit', payroll)
    expect(h.auditRows[0]).toMatchObject({ action: 'payroll_run.submitted', entityId: id, metadata: { period: '2026-10' } })
  })
})

describe('approving a run', () => {
  it('lets an independent approver approve it', async () => {
    const id = await submitted()
    const res = await act(id, 'approve', approver)
    expect(res.status).toBe(200)
    expect(res.body.run).toMatchObject({ status: 'APPROVED', approvedBy: { id: approver.id } })
  })

  it('stops the person who prepared and submitted a run approving it, even an administrator', async () => {
    const id = await start('2026-10', admin)
    await act(id, 'calculate', admin)
    await act(id, 'submit', admin)
    const res = await act(id, 'approve', admin)
    expect(res.status).toBe(403)
    expect(res.body.error.message).toBe('You prepared or submitted this payroll run, so someone else must approve it.')
    expect(await statusOf(id)).toBe('PENDING_APPROVAL')
  })

  it('stops the person who submitted it approving it, even if someone else prepared it', async () => {
    const id = await start('2026-10', payroll)
    await act(id, 'calculate', payroll)
    await act(id, 'submit', admin) // an administrator submits what the payroll officer prepared
    expect((await act(id, 'approve', admin)).status).toBe(403)
    expect((await act(id, 'approve', approver)).status).toBe(200)
  })

  it('does not let a payroll officer approve (they have no approval permission)', async () => {
    const id = await submitted()
    expect((await act(id, 'approve', payroll)).status).toBe(403)
  })

  it('only approves a run that is waiting for approval', async () => {
    const id = await calculated()
    const res = await act(id, 'approve', approver)
    expect(res.status).toBe(409)
    expect(res.body.error.message).toBe('This payroll run is calculated, so it cannot be approved.')
  })

  it('logs the approval by month only', async () => {
    const id = await submitted()
    h.auditRows.length = 0
    await act(id, 'approve', approver)
    expect(h.auditRows[0]).toMatchObject({ action: 'payroll_run.approved', entityId: id, actorUserId: approver.id, metadata: { period: '2026-10' } })
  })
})

describe('sending a run back', () => {
  it('returns it to draft with the reason kept, and forgets the submission', async () => {
    const id = await submitted()
    const res = await act(id, 'reject', approver, { reason: '  Overtime looks wrong  ' })
    expect(res.status).toBe(200)
    expect(res.body.run).toMatchObject({ status: 'DRAFT', submittedBy: null, submittedAt: null, reason: 'Overtime looks wrong' })
    expect(h.auditRows.at(-1)).toMatchObject({ action: 'payroll_run.rejected', metadata: { period: '2026-10', reason: 'Overtime looks wrong' } })
  })

  it('can then be calculated and submitted again', async () => {
    const id = await submitted()
    await act(id, 'reject', approver, { reason: 'Please recheck' })
    expect((await act(id, 'calculate', payroll)).status).toBe(200)
    expect((await act(id, 'submit', payroll)).status).toBe(200)
  })

  it('needs a reason', async () => {
    const id = await submitted()
    expect((await act(id, 'reject', approver, {})).status).toBe(400)
    expect((await act(id, 'reject', approver, { reason: 'x' })).status).toBe(400)
    expect(await statusOf(id)).toBe('PENDING_APPROVAL')
  })

  it('is for an independent approver, and only while waiting for approval', async () => {
    const id = await start('2026-10', admin)
    await act(id, 'calculate', admin)
    await act(id, 'submit', admin)
    expect((await act(id, 'reject', admin, { reason: 'Changed my mind' })).status).toBe(403)
    expect((await act(await calculated('2026-09'), 'reject', approver, { reason: 'Too early' })).status).toBe(409)
  })
})

describe('finalizing a run', () => {
  it('locks an approved run for good', async () => {
    const id = await approved()
    const res = await act(id, 'finalize', approver2)
    expect(res.status).toBe(200)
    expect(res.body.run).toMatchObject({ status: 'FINALIZED', approvedBy: { id: approver.id }, finalizedBy: { id: approver2.id } })
    expect(res.body.run.finalizedAt).toBeTruthy()
  })

  it('lets the approver who approved it finalize it too', async () => {
    const id = await approved()
    expect((await act(id, 'finalize', approver)).status).toBe(200)
  })

  it('stops whoever prepared or submitted the run finalizing it', async () => {
    const id = await start('2026-10', admin)
    await act(id, 'calculate', admin)
    await act(id, 'submit', admin)
    await act(id, 'approve', approver)
    const res = await act(id, 'finalize', admin)
    expect(res.status).toBe(403)
    expect(res.body.error.message).toBe('You prepared or submitted this payroll run, so someone else must finalize it.')
    expect(await statusOf(id)).toBe('APPROVED')
  })

  it('only finalizes an approved run', async () => {
    const id = await submitted()
    const res = await act(id, 'finalize', approver)
    expect(res.status).toBe(409)
    expect(res.body.error.message).toBe('This payroll run is waiting for approval, so it cannot be finalized.')
  })

  it('refuses if pay changed after the approval, so what is approved is what is paid', async () => {
    const id = await approved()
    h.payItems.push({ id: nextId(), organizationId: ORG_A, employeeId: ann, kind: 'ALLOWANCE', name: 'House', amount: '10000.00', isTaxable: true, effectiveFrom: '2026-01-01', effectiveTo: null })
    const res = await act(id, 'finalize', approver)
    expect(res.status).toBe(409)
    expect(res.body.error.message).toBe(
      'Pay or payroll inputs have changed since this run was calculated (EMP-001). Cancel this run and start a new one, so that what is approved is what is paid.',
    )
    expect(await statusOf(id)).toBe('APPROVED')
  })

  it('keeps the calculation as it was: later changes to pay do not rewrite a finalized run', async () => {
    const id = await approved()
    await act(id, 'finalize', approver)
    h.payItems.push({ id: nextId(), organizationId: ORG_A, employeeId: ann, kind: 'ALLOWANCE', name: 'House', amount: '10000.00', isTaxable: true, effectiveFrom: '2026-01-01', effectiveTo: null })
    const { run, lines } = (await get(`/payroll-runs/${id}`, payroll)).body
    expect(run.totals.totalGross).toBe('150000.00')
    expect(lines[0].grossPay).toBe('100000.00')
    expect((await get(`/payroll-runs/${id}/lines/${ann}`, payroll)).body.line.calculation.grossPay).toBe('100000.00')
  })

  it('is the end of the road: nothing can be done to a finalized run', async () => {
    const id = await approved()
    await act(id, 'finalize', approver)
    for (const [action, who, body] of [
      ['calculate', payroll, undefined], ['submit', payroll, undefined], ['approve', approver2, undefined],
      ['reject', approver2, { reason: 'Too late' }], ['finalize', approver2, undefined], ['cancel', payroll, { reason: 'Too late' }],
    ] as const) {
      const res = await act(id, action, who, body)
      expect(res.status, action).toBe(409)
      expect(res.body.error.message, action).toContain('is finalized, so it cannot be')
    }
    expect(await statusOf(id)).toBe('FINALIZED')
  })

  it('logs the finalization by month only', async () => {
    const id = await approved()
    h.auditRows.length = 0
    await act(id, 'finalize', approver)
    expect(h.auditRows[0]).toMatchObject({ action: 'payroll_run.finalized', entityId: id, metadata: { period: '2026-10' } })
  })
})

describe('cancelling a run', () => {
  it.each([
    ['a draft', async () => start()],
    ['a calculated run', async () => calculated()],
    ['a run waiting for approval', async () => submitted()],
    ['an approved run', async () => approved()],
  ])('stops %s, with the reason and who did it, and gives its month back', async (_label, make) => {
    const id = await make()
    const res = await act(id, 'cancel', payroll, { reason: '  Started in error  ' })
    expect(res.status).toBe(200)
    expect(res.body.run).toMatchObject({ status: 'CANCELLED', cancelledBy: { id: payroll.id }, reason: 'Started in error' })
    expect((await post('/payroll-runs', payroll, { period: '2026-10' })).status).toBe(201)
  })

  it('needs a reason, and cannot cancel twice', async () => {
    const id = await start()
    expect((await act(id, 'cancel', payroll, {})).status).toBe(400)
    await act(id, 'cancel', payroll, { reason: 'Wrong month' })
    const again = await act(id, 'cancel', payroll, { reason: 'Again' })
    expect(again.status).toBe(409)
    expect(again.body.error.message).toBe('This payroll run is cancelled, so it cannot be cancelled.')
  })

  it('logs the reason', async () => {
    const id = await start()
    h.auditRows.length = 0
    await act(id, 'cancel', payroll, { reason: 'Wrong month' })
    expect(h.auditRows[0]).toMatchObject({ action: 'payroll_run.cancelled', metadata: { period: '2026-10', reason: 'Wrong month' } })
  })
})

describe('who may do what', () => {
  it('lets payroll officers read, start, calculate, submit and cancel, but not approve, send back or finalize', async () => {
    const id = await submitted()
    expect((await get('/payroll-runs', payroll)).status).toBe(200)
    expect((await act(id, 'approve', payroll)).status).toBe(403)
    expect((await act(id, 'reject', payroll, { reason: 'No' })).status).toBe(403)
    expect((await act(id, 'finalize', payroll)).status).toBe(403)
  })

  it('lets approvers read, approve, send back and finalize, but not start, calculate, submit or cancel', async () => {
    const id = await submitted()
    expect((await get(`/payroll-runs/${id}`, approver)).status).toBe(200)
    expect((await post('/payroll-runs', approver, { period: '2026-09' })).status).toBe(403)
    expect((await act(id, 'calculate', approver)).status).toBe(403)
    expect((await act(id, 'submit', approver)).status).toBe(403)
    expect((await act(id, 'cancel', approver, { reason: 'No' })).status).toBe(403)
    expect((await act(id, 'approve', approver)).status).toBe(200)
  })

  it('keeps HR and plain employees out of payroll runs entirely', async () => {
    const id = await calculated()
    for (const who of [hr, staff]) {
      expect((await get('/payroll-runs', who)).status).toBe(403)
      expect((await get(`/payroll-runs/${id}`, who)).status).toBe(403)
      expect((await get(`/payroll-runs/${id}/lines/${ann}`, who)).status).toBe(403)
      expect((await post('/payroll-runs', who, { period: '2026-09' })).status).toBe(403)
      expect((await act(id, 'calculate', who)).status).toBe(403)
    }
  })

  it('needs a login', async () => {
    expect((await request(h.app).get('/payroll-runs')).status).toBe(401)
    expect((await request(h.app).post('/payroll-runs').send({ period: '2026-10' })).status).toBe(401)
  })
})

describe('the audit trail across a whole run', () => {
  it('records every step in order and never an amount', async () => {
    const id = await start()
    await act(id, 'calculate', payroll)
    await act(id, 'submit', payroll)
    await act(id, 'approve', approver)
    await act(id, 'finalize', approver2)
    expect(h.auditRows.map((r) => r.action)).toEqual([
      'payroll_run.created', 'payroll_run.calculated', 'payroll_run.submitted', 'payroll_run.approved', 'payroll_run.finalized',
    ])
    expect(h.auditRows.map((r) => r.actorUserId)).toEqual([payroll.id, payroll.id, payroll.id, approver.id, approver2.id])
    expect(JSON.stringify(h.auditRows)).not.toMatch(/100000|70441|150000|109470|25154/)
  })
})