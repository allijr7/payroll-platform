import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UserRecord } from '../auth/auth.repository.js'
import { ORG_A, ORG_B, createHarness, makeUser, nextId } from '../test/harness.js'

let admin: UserRecord, hr: UserRecord, payroll: UserRecord, approver: UserRecord, approver2: UserRecord
let annUser: UserRecord, benUser: UserRecord, loneUser: UserRecord, adminB: UserRecord
let h: ReturnType<typeof createHarness>
let ann: string // EMP-001, basic 100,000, login: annUser
let ben: string // EMP-002, basic 50,000, login: benUser

const as = async (who: UserRecord) => ({ Authorization: await h.bearer(who) })
const binary = (res: { on: (e: string, f: (c?: Buffer) => void) => void }, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = []
  res.on('data', (c) => chunks.push(c as Buffer))
  res.on('end', () => cb(null, Buffer.concat(chunks)))
}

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
  admin = makeUser(ORG_A, 'ADMIN', 'admin@a.example')
  hr = makeUser(ORG_A, 'HR_OFFICER', 'hr@a.example')
  payroll = makeUser(ORG_A, 'PAYROLL_OFFICER', 'payroll@a.example')
  approver = makeUser(ORG_A, 'APPROVER', 'approver@a.example')
  approver2 = makeUser(ORG_A, 'APPROVER', 'approver2@a.example')
  annUser = makeUser(ORG_A, 'EMPLOYEE', 'ann@a.example')
  benUser = makeUser(ORG_A, 'EMPLOYEE', 'ben@a.example')
  loneUser = makeUser(ORG_A, 'EMPLOYEE', 'lone@a.example')
  adminB = makeUser(ORG_B, 'ADMIN', 'admin@b.example')
  h = createHarness([admin, hr, payroll, approver, approver2, annUser, benUser, loneUser, adminB])
  ann = await addEmployee('EMP-001')
  ben = await addEmployee('EMP-002')
  setBasic(ann, '100000.00')
  setBasic(ben, '50000.00')
  link(ann, annUser)
  link(ben, benUser)
  h.auditRows.length = 0
})

const post = async (path: string, who: UserRecord, body?: object) => request(h.app).post(path).set(await as(who)).send(body)
const get = async (path: string, who: UserRecord) => request(h.app).get(path).set(await as(who))
const getBinary = async (path: string, who: UserRecord) => request(h.app).get(path).set(await as(who)).buffer(true).parse(binary)
const act = (id: string, action: string, who: UserRecord) => post(`/payroll-runs/${id}/${action}`, who)

// A run taken as far as a given step
async function run(period = '2026-10', upTo: 'calculated' | 'approved' | 'finalized' = 'finalized') {
  const id = (await post('/payroll-runs', payroll, { period })).body.run.id as string
  await act(id, 'calculate', payroll)
  if (upTo === 'calculated') return id
  await act(id, 'submit', payroll)
  await act(id, 'approve', approver)
  if (upTo === 'approved') return id
  await act(id, 'finalize', approver2)
  return id
}

describe('my payslips', () => {
  it('lists nothing until a run is finalized, then the employee\'s own payslip', async () => {
    expect((await get('/payslips/mine', annUser)).body).toEqual({ linked: true, payslips: [] })
    const id = await run()
    const res = await get('/payslips/mine', annUser)
    expect(res.status).toBe(200)
    expect(res.body.payslips).toHaveLength(1)
    expect(res.body.payslips[0]).toMatchObject({ runId: id, period: '2026-10', grossPay: '100000.00', netPay: '70441.65' })
  })

  it('shows each employee only their own', async () => {
    await run()
    expect((await get('/payslips/mine', benUser)).body.payslips.map((p: { netPay: string }) => p.netPay)).toEqual(['39029.15'])
    expect((await get('/payslips/mine', annUser)).body.payslips.map((p: { netPay: string }) => p.netPay)).toEqual(['70441.65'])
  })

  it('lists newest month first', async () => {
    await run('2026-09')
    await run('2026-10')
    expect((await get('/payslips/mine', annUser)).body.payslips.map((p: { period: string }) => p.period)).toEqual(['2026-10', '2026-09'])
  })

  it('does not list a run that is not finalized', async () => {
    await run('2026-10', 'approved')
    expect((await get('/payslips/mine', annUser)).body.payslips).toEqual([])
  })

  it('says so when a login has not been linked to an employee record', async () => {
    await run()
    expect((await get('/payslips/mine', loneUser)).body).toEqual({ linked: false, payslips: [] })
  })

  it('is only for people who have payslips of their own: not payroll officers, approvers or HR', async () => {
    for (const who of [payroll, approver, hr]) expect((await get('/payslips/mine', who)).status).toBe(403)
    expect((await request(h.app).get('/payslips/mine')).status).toBe(401)
  })
})

describe('reading a payslip', () => {
  it('gives an employee their own, with who they are, who pays, and the figures as worked out', async () => {
    const id = await run()
    const res = await get(`/payslips/${id}/${ann}`, annUser)
    expect(res.status).toBe(200)
    const slip = res.body.payslip
    expect(slip).toMatchObject({
      runId: id, period: '2026-10',
      employer: { name: 'UrbanLink Logistics Ltd', kraPin: 'P051234567X' },
      employee: { id: ann, number: 'EMP-001', jobTitle: 'Clerk' },
      grossPay: '100000.00', taxablePay: '89750.00', paye: '19308.35', totalDeductions: '29558.35', netPay: '70441.65',
      employerContributions: { nssf: '6000.00', housingLevy: '1500.00', total: '7500.00' },
    })
    expect(slip.employee.kraPin).toMatch(/^A\d{9}Z$/)
    expect(slip.statutory.map((l: { amount: string }) => l.amount)).toEqual(['6000.00', '2750.00', '1500.00'])
  })

  it('leaves off what the engine says about itself', async () => {
    const id = await run()
    const slip = (await get(`/payslips/${id}/${ann}`, annUser)).body.payslip
    for (const internal of ['issues', 'warnings', 'shortfall', 'ratesDate']) expect(Object.keys(slip)).not.toContain(internal)
  })

  it('treats someone else\'s payslip exactly like one that does not exist', async () => {
    const id = await run()
    const others = await get(`/payslips/${id}/${ben}`, annUser)
    const nothing = await get(`/payslips/${id}/${nextId()}`, annUser)
    expect(others.status).toBe(404)
    expect(others.body).toEqual(nothing.body)
  })

  it('lets payroll officers and administrators read anyone\'s', async () => {
    const id = await run()
    for (const who of [payroll, admin]) {
      expect((await get(`/payslips/${id}/${ann}`, who)).body.payslip.netPay).toBe('70441.65')
      expect((await get(`/payslips/${id}/${ben}`, who)).body.payslip.netPay).toBe('39029.15')
    }
  })

  it('keeps HR, approvers and logins with no employee record out', async () => {
    const id = await run()
    for (const who of [hr, approver]) expect((await get(`/payslips/${id}/${ann}`, who)).status).toBe(403)
    expect((await get(`/payslips/${id}/${ann}`, loneUser)).status).toBe(404)
  })

  it('is not there before the run is finalized: "not found" to the employee, with the reason for payroll staff', async () => {
    const id = await run('2026-10', 'approved')
    expect((await get(`/payslips/${id}/${ann}`, annUser)).status).toBe(404)
    const staff = await get(`/payslips/${id}/${ann}`, payroll)
    expect(staff.status).toBe(409)
    expect(staff.body.error.message).toBe('Payslips are available once the payroll run is finalized.')
  })

  it('never crosses organizations', async () => {
    const id = await run()
    expect((await get(`/payslips/${id}/${ann}`, adminB)).status).toBe(404)
  })

  it('says "not found" for ids that do not exist or are not ids', async () => {
    const id = await run()
    expect((await get(`/payslips/${nextId()}/${ann}`, payroll)).status).toBe(404)
    expect((await get(`/payslips/${id}/${nextId()}`, payroll)).status).toBe(404)
    expect((await get('/payslips/nope/nope', payroll)).status).toBe(404)
  })

  it('does not log merely looking at a payslip', async () => {
    const id = await run()
    h.auditRows.length = 0
    await get(`/payslips/${id}/${ann}`, annUser)
    expect(h.auditRows).toHaveLength(0)
  })
})

describe('downloading a payslip as a PDF', () => {
  it('gives an employee their own as an attachment that is never kept', async () => {
    const id = await run()
    const res = await getBinary(`/payslips/${id}/${ann}/pdf`, annUser)
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toBe('application/pdf')
    expect(res.headers['content-disposition']).toBe('attachment; filename="payslip-EMP-001-2026-10.pdf"')
    expect(res.headers['cache-control']).toBe('private, no-store')
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-')
  })

  it('is the same file every time', async () => {
    const id = await run()
    const a = (await getBinary(`/payslips/${id}/${ann}/pdf`, annUser)).body as Buffer
    const b = (await getBinary(`/payslips/${id}/${ann}/pdf`, payroll)).body as Buffer
    expect(a.equals(b)).toBe(true)
  })

  it('follows the same rules as reading it: not someone else\'s, not before finalization', async () => {
    const id = await run()
    expect((await getBinary(`/payslips/${id}/${ben}/pdf`, annUser)).status).toBe(404)
    expect((await getBinary(`/payslips/${id}/${ann}/pdf`, hr)).status).toBe(403)
    expect((await getBinary(`/payslips/${id}/${ben}/pdf`, payroll)).status).toBe(200)
    const early = await run('2026-09', 'approved')
    expect((await getBinary(`/payslips/${early}/${ann}/pdf`, annUser)).status).toBe(404)
  })

  it('logs each download, by run, employee and month, and never an amount', async () => {
    const id = await run()
    h.auditRows.length = 0
    await getBinary(`/payslips/${id}/${ann}/pdf`, annUser)
    expect(h.auditRows).toHaveLength(1)
    expect(h.auditRows[0]).toMatchObject({ action: 'payslip.downloaded', entityType: 'Payslip', entityId: id, actorUserId: annUser.id, metadata: { employeeId: ann, period: '2026-10' } })
    expect(JSON.stringify(h.auditRows)).not.toMatch(/70441|100000|19308/)
  })
})

describe('reports on a finalized run', () => {
  it('gives the month\'s totals, and what has to be paid over, to anyone who may read reports', async () => {
    const id = await run()
    for (const who of [payroll, approver, hr, admin]) {
      const res = await get(`/payroll-runs/${id}/reports/summary`, who)
      expect(res.status).toBe(200)
      expect(res.body.run).toMatchObject({ id, period: '2026-10' })
      expect(res.body.summary).toMatchObject({ employeeCount: 2, grossPay: '150000.00', netPay: '109470.80', employerCost: '11250.00' })
      expect(res.body.summary.remittances.map((r: { code: string; total: string }) => [r.code, r.total])).toEqual([
        ['PAYE', '25154.20'], ['NSSF', '18000.00'], ['SHIF', '4125.00'], ['AHL', '4500.00'],
      ])
    }
  })

  it('is not available before the run is finalized', async () => {
    const id = await run('2026-10', 'approved')
    const res = await get(`/payroll-runs/${id}/reports/summary`, payroll)
    expect(res.status).toBe(409)
    expect(res.body.error.message).toBe('Reports are available once the payroll run is finalized.')
    expect((await get(`/payroll-runs/${id}/reports/register`, payroll)).status).toBe(409)
    expect((await get(`/payroll-runs/${id}/reports/register/csv`, payroll)).status).toBe(409)
  })

  it('keeps plain employees out of every report', async () => {
    const id = await run()
    for (const path of ['summary', 'register', 'paye', 'register/csv']) expect((await get(`/payroll-runs/${id}/reports/${path}`, annUser)).status).toBe(403)
  })

  it('shows the register, with totals, and no identification numbers, to anyone who may read reports', async () => {
    const id = await run()
    const res = await get(`/payroll-runs/${id}/reports/register`, approver)
    expect(res.status).toBe(200)
    const { table } = res.body
    expect(table.columns.map((c: { header: string }) => c.header)).not.toContain('KRA PIN')
    expect(table.rows.map((r: string[]) => [r[0], r[2], r[10]])).toEqual([['EMP-001', '100000.00', '70441.65'], ['EMP-002', '50000.00', '39029.15']])
    expect(table.totals.slice(0, 3)).toEqual(['TOTAL', '', '150000.00'])
  })

  it('gives the schedules that carry KRA PINs only to those who may see KRA PINs: not approvers', async () => {
    const id = await run()
    for (const kind of ['paye', 'nssf', 'shif', 'housing-levy']) {
      expect((await get(`/payroll-runs/${id}/reports/${kind}`, approver)).status, `${kind} for an approver`).toBe(403)
      expect((await get(`/payroll-runs/${id}/reports/${kind}/csv`, approver)).status, `${kind} csv for an approver`).toBe(403)
      for (const who of [hr, payroll, admin]) expect((await get(`/payroll-runs/${id}/reports/${kind}`, who)).status, `${kind} for ${who.role}`).toBe(200)
    }
  })

  it('puts the KRA PIN and the tax steps in the PAYE schedule', async () => {
    const id = await run()
    const { table } = (await get(`/payroll-runs/${id}/reports/paye`, payroll)).body
    expect(table.rows[0][0]).toMatch(/^A\d{9}Z$/)
    expect(table.rows[0].slice(1)).toEqual(['EMP-001', 'Person Test', '100000.00', '6000.00', '2750.00', '1500.00', '89750.00', '21708.35', '2400.00', '19308.35'])
    expect(table.totals[table.columns.findIndex((c: { header: string }) => c.header === 'PAYE')]).toBe('25154.20')
  })

  it('knows only the reports it has', async () => {
    const id = await run()
    expect((await get(`/payroll-runs/${id}/reports/payslips`, payroll)).status).toBe(404)
    expect((await get(`/payroll-runs/${id}/reports/p9`, payroll)).status).toBe(404) // a P9 belongs to an employee and a year
  })

  it('does not cross organizations, or answer for an unknown run', async () => {
    const id = await run()
    expect((await get(`/payroll-runs/${id}/reports/summary`, adminB)).status).toBe(404)
    expect((await get(`/payroll-runs/${nextId()}/reports/summary`, payroll)).status).toBe(404)
    expect((await get('/payroll-runs/nope/reports/summary', payroll)).status).toBe(404)
  })
})

describe('downloading a report as a CSV', () => {
  it('gives the register as a file named for its month, that is never kept', async () => {
    const id = await run()
    const res = await get(`/payroll-runs/${id}/reports/register/csv`, approver)
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8')
    expect(res.headers['content-disposition']).toBe('attachment; filename="payroll-register-2026-10.csv"')
    expect(res.headers['cache-control']).toBe('private, no-store')
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    const lines = (res.text as string).split('\r\n')
    expect(lines[0]).toBe('Employee no,Name,Gross pay,Taxable gross pay,NSSF,SHIF,Housing levy,PAYE,Other deductions,Total deductions,Net pay,Employer NSSF,Employer housing levy')
    expect(lines[1]).toBe('EMP-001,Person Test,100000.00,100000.00,6000.00,2750.00,1500.00,19308.35,0.00,29558.35,70441.65,6000.00,1500.00')
    expect(lines[3]).toBe('TOTAL,,150000.00,150000.00,9000.00,4125.00,2250.00,25154.20,0.00,40529.20,109470.80,9000.00,2250.00')
  })

  it('names each schedule for its kind', async () => {
    const id = await run()
    const names = await Promise.all(
      ['paye', 'nssf', 'shif', 'housing-levy'].map(async (kind) => (await get(`/payroll-runs/${id}/reports/${kind}/csv`, payroll)).headers['content-disposition']),
    )
    expect(names).toEqual([
      'attachment; filename="paye-schedule-2026-10.csv"', 'attachment; filename="nssf-schedule-2026-10.csv"',
      'attachment; filename="shif-schedule-2026-10.csv"', 'attachment; filename="housing-levy-schedule-2026-10.csv"',
    ])
  })

  it('logs each export, by kind and month, and never an amount', async () => {
    const id = await run()
    h.auditRows.length = 0
    await get(`/payroll-runs/${id}/reports/register/csv`, approver)
    await get(`/payroll-runs/${id}/reports/paye/csv`, payroll)
    expect(h.auditRows.map((r) => [r.action, r.actorUserId, r.metadata])).toEqual([
      ['report.exported', approver.id, { kind: 'register', period: '2026-10' }],
      ['report.exported', payroll.id, { kind: 'paye', period: '2026-10' }],
    ])
    expect(JSON.stringify(h.auditRows)).not.toMatch(/150000|109470|25154/)
  })

  it('does not log viewing the same report on screen', async () => {
    const id = await run()
    h.auditRows.length = 0
    await get(`/payroll-runs/${id}/reports/register`, approver)
    await get(`/payroll-runs/${id}/reports/summary`, approver)
    expect(h.auditRows).toHaveLength(0)
  })
})

describe('a P9 for one employee and year', () => {
  it('fills in the months that have a finalized run, and leaves the rest blank', async () => {
    await run('2026-09')
    await run('2026-10')
    const res = await get(`/employees/${ann}/p9?year=2026`, payroll)
    expect(res.status).toBe(200)
    expect(res.body.employee).toMatchObject({ id: ann, number: 'EMP-001' })
    const { table } = res.body
    expect(table.rows).toHaveLength(12)
    const paye = table.columns.findIndex((c: { header: string }) => c.header === 'PAYE')
    expect(table.rows.map((r: string[]) => r[paye])).toEqual(['', '', '', '', '', '', '', '', '19308.35', '19308.35', '', ''])
    expect(table.totals[paye]).toBe('38616.70')
  })

  it('shows a year with nothing finalized as blank, not as an error', async () => {
    const res = await get(`/employees/${ann}/p9?year=2025`, payroll)
    expect(res.status).toBe(200)
    expect(res.body.table.rows.every((r: string[]) => r.slice(1).every((c) => c === ''))).toBe(true)
  })

  it('is for those who may read reports and see KRA PINs: HR, payroll officers and administrators', async () => {
    await run()
    for (const who of [hr, payroll, admin]) expect((await get(`/employees/${ann}/p9?year=2026`, who)).status).toBe(200)
    for (const who of [approver, annUser]) expect((await get(`/employees/${ann}/p9?year=2026`, who)).status).toBe(403)
  })

  it('needs a sensible year', async () => {
    for (const year of ['', '?year=26', '?year=abcd', '?year=1999', '?year=2101']) {
      expect((await get(`/employees/${ann}/p9${year}`, payroll)).status, year).toBe(400)
    }
  })

  it('says "not found" for an unknown employee, a bad id, or another organization\'s employee', async () => {
    expect((await get(`/employees/${nextId()}/p9?year=2026`, payroll)).status).toBe(404)
    expect((await get('/employees/nope/p9?year=2026', payroll)).status).toBe(404)
    expect((await get(`/employees/${ann}/p9?year=2026`, adminB)).status).toBe(404)
  })

  it('downloads as a CSV named for the employee and year, and logs it', async () => {
    await run()
    h.auditRows.length = 0
    const res = await get(`/employees/${ann}/p9/csv?year=2026`, payroll)
    expect(res.status).toBe(200)
    expect(res.headers['content-disposition']).toBe('attachment; filename="p9-EMP-001-2026.csv"')
    const lines = (res.text as string).split('\r\n')
    expect(lines[0]).toBe('Month,Basic salary,Gross pay,NSSF,SHIF,Housing levy,Taxable pay,Tax charged,Personal relief,PAYE')
    expect(lines[10]).toBe('October,100000.00,100000.00,6000.00,2750.00,1500.00,89750.00,21708.35,2400.00,19308.35')
    expect(lines[1]).toBe('January,,,,,,,,,')
    expect(h.auditRows).toHaveLength(1)
    expect(h.auditRows[0]).toMatchObject({ action: 'report.exported', entityId: ann, metadata: { kind: 'p9', year: '2026' } })
  })
})