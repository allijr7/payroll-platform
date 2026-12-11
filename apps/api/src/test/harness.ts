import type { AuditLogEntry, DepartmentDto, OrganizationDto, UserSummary, ActorRef, PayrollRunDto, PayrollRunLineDto } from '@payroll/contracts'
import { employedDuring, summarizeRun, selectRunRecipients, EMAIL_STATUSES, type EmailStatus, type FailedEmailDto } from '@payroll/contracts'
import { createApp, type AppDeps } from '../app.js'
import type { AuditEntry, AuditRepository } from '../audit/audit.repository.js'
import type { UserRecord, UserRepository } from '../auth/auth.repository.js'
import { createAuthService } from '../auth/auth.service.js'
import { createTokenService } from '../auth/tokens.js'
import { conflict } from '../errors/app-error.js'
import { createUserService } from '../users/users.service.js'
import type { DepartmentRepository } from '../departments/departments.repository.js'
import { createDepartmentService } from '../departments/departments.service.js'
import type { EmployeeRecord, EmployeeRepository } from '../employees/employees.repository.js'
import { createEmployeeService } from '../employees/employees.service.js'
import type { ContractRecord, ContractRepository } from '../contracts/contracts.repository.js'
import { createContractService } from '../contracts/contracts.service.js'
import type { OrganizationRepository } from '../organization/organization.repository.js'
import { createOrganizationService } from '../organization/organization.service.js'
import type { PayItemRecord, PayItemRepository } from '../pay-items/pay-items.repository.js'
import { createPayItemService } from '../pay-items/pay-items.service.js'
import type { PayrollInputRecord, PayrollInputRepository } from '../payroll-inputs/payroll-inputs.repository.js'
import { createPayrollInputService } from '../payroll-inputs/payroll-inputs.service.js'
import { createPayrollPreviewService } from '../payroll/payroll-preview.service.js'
import type { NewRunLine, PayrollRunRepository } from '../payroll-runs/payroll-runs.repository.js'
import { createPayrollRunService } from '../payroll-runs/payroll-runs.service.js'
import type { ReportsRepository } from '../reports/reports.repository.js'
import { createReportsService } from '../reports/reports.service.js'
import type { NotificationRepository, NotificationRow } from '../notifications/notifications.repository.js'
import { createNotificationService } from '../notifications/notifications.service.js'
import type { EmailAdminRepository } from '../email/email-admin.repository.js'
import { createEmailAdminService } from '../email/email-admin.service.js'

export const SECRET = 'a-test-secret-that-is-at-least-32-characters-long'
export const ORG_A = '0199a000-0000-7000-8000-0000000000a1'
export const ORG_B = '0199a000-0000-7000-8000-0000000000b1'
// The date "today" always is inside the tests, so statuses never change with the real calendar
export const TODAY = '2026-10-15'

let counter = 1000
// Increasing ids, like the time-ordered UUIDs the real database generates
export const nextId = () => `0199a000-0000-7000-8000-${String(++counter).padStart(12, '0')}`

export const makeUser = (organizationId: string, role: UserRecord['role'], email: string, passwordHash = 'unused'): UserRecord => ({
  id: nextId(),
  organizationId,
  email,
  passwordHash,
  role,
  isActive: true,
  passwordChangedAt: null,
})

// Same behaviour as the Prisma repositories, but in memory
export function createFakes(initial: UserRecord[]) {
  const users = [...initial]
  type Stored = EmployeeRecord & { organizationId: string }
  const employees: Stored[] = []
  const auditRows: (AuditLogEntry & { organizationId: string })[] = []
  const summary = (u: UserRecord): UserSummary => {
    const linked = employees.find((e) => (e as { userId?: string | null }).userId === u.id)
    return {
      id: u.id, email: u.email, role: u.role, isActive: u.isActive, createdAt: '2026-10-08T00:00:00.000Z',
      employee: linked ? { id: linked.id, employeeNumber: linked.employeeNumber } : null,
    }
  }
  const pushAudit = (entry: AuditEntry) => {
    const actor = users.find((u) => u.id === entry.actorUserId)
    auditRows.push({
      id: nextId(),
      organizationId: entry.organizationId,
      action: entry.action,
      actorUserId: entry.actorUserId,
      actorEmail: actor?.email ?? null,
      entityType: entry.entityType,
      entityId: entry.entityId,
      metadata: entry.metadata ?? null,
      ipAddress: entry.ipAddress ?? null,
      createdAt: '2026-10-08T00:00:00.000Z',
    })
  }

  const userRepo: UserRepository = {
    findByEmail: async (email) => users.find((u) => u.email === email) ?? null,
    findById: async (id) => users.find((u) => u.id === id) ?? null,
    listByOrganization: async (organizationId) => users.filter((u) => u.organizationId === organizationId).map(summary),
    findSummary: async (id, organizationId) => {
      const found = users.find((u) => u.id === id && u.organizationId === organizationId)
      return found ? summary(found) : null
    },
    createWithAudit: async (data, buildAudit) => {
      if (users.some((u) => u.email === data.email)) throw conflict('A user with this email already exists')
      const created: UserRecord = { id: nextId(), isActive: true, passwordChangedAt: null, ...data }
      users.push(created)
      buildAudit(summary(created)).forEach(pushAudit)
      return summary(created)
    },
    updateWithAudit: async (id, organizationId, changes, buildAudit) => {
      const found = users.find((u) => u.id === id && u.organizationId === organizationId)
      if (!found) return null
      Object.assign(found, changes)
      buildAudit(summary(found)).forEach(pushAudit)
      return summary(found)
    },
    changePasswordWithAudit: async (userId, passwordHash, buildAudit) => {
      const found = users.find((u) => u.id === userId)!
      found.passwordHash = passwordHash
      found.passwordChangedAt = new Date()
      buildAudit().forEach(pushAudit)
    },
  }

  const auditRepo: AuditRepository & { failNextWrite: boolean } = {
    failNextWrite: false,
    record: async (entry) => {
      if (auditRepo.failNextWrite) throw new Error('audit database unavailable')
      pushAudit(entry)
    },
    list: async (organizationId, { limit, cursor }) => {
      const mine = auditRows.filter((r) => r.organizationId === organizationId).sort((a, b) => (a.id < b.id ? 1 : -1))
      const start = cursor ? mine.findIndex((r) => r.id === cursor) + 1 : 0
      const slice = mine.slice(start, start + limit + 1)
      const page = slice.slice(0, limit)
      const entries = page.map(({ organizationId: _org, ...rest }) => rest)
      return { entries, nextCursor: slice.length > limit ? (page[page.length - 1]?.id ?? null) : null }
    },
  }

  const organizations: Record<string, OrganizationDto> = {
    [ORG_A]: { id: ORG_A, name: 'Acme Ltd', kraPin: null, nssfEmployerNumber: null, shaEmployerNumber: null },
    [ORG_B]: { id: ORG_B, name: 'Globex Ltd', kraPin: null, nssfEmployerNumber: null, shaEmployerNumber: null },
  }
  const organizationRepo: OrganizationRepository = {
    get: async (id) => organizations[id] ?? null,
    updateWithAudit: async (id, changes, buildAudit) => {
      Object.assign(organizations[id]!, changes)
      buildAudit(organizations[id]!).forEach(pushAudit)
      return organizations[id]!
    },
  }

  const departments: (DepartmentDto & { organizationId: string })[] = []
  const strip = ({ organizationId: _o, ...dto }: DepartmentDto & { organizationId: string }): DepartmentDto => dto
  const departmentRepo: DepartmentRepository = {
    list: async (orgId) => departments.filter((d) => d.organizationId === orgId).map(strip).sort((a, b) => a.name.localeCompare(b.name)),
    find: async (id, orgId) => {
      const found = departments.find((d) => d.id === id && d.organizationId === orgId)
      return found ? strip(found) : null
    },
    nameTaken: async (orgId, name, exceptId) =>
      departments.some((d) => d.organizationId === orgId && d.id !== exceptId && d.name.toLowerCase() === name.toLowerCase()),
    createWithAudit: async (data, buildAudit) => {
      const created = { id: nextId(), isActive: true, createdAt: '2026-10-08T00:00:00.000Z', ...data }
      departments.push(created)
      buildAudit(strip(created)).forEach(pushAudit)
      return strip(created)
    },
    updateWithAudit: async (id, orgId, changes, buildAudit) => {
      const found = departments.find((d) => d.id === id && d.organizationId === orgId)
      if (!found) return null
      Object.assign(found, changes)
      buildAudit(strip(found)).forEach(pushAudit)
      return strip(found)
    },
  }

  const strip2 = ({ organizationId: _o, ...record }: Stored): EmployeeRecord => record
  const withLogin = (e: Stored) => {
    const linked = users.find((u) => u.id === (e as Stored & { userId?: string }).userId)
    e.login = linked ? { userId: linked.id, email: linked.email } : null
    const dept = departments.find((d) => d.id === e.departmentId)
    e.departmentName = dept?.name ?? null
    return e
  }
  const employeeRepo: EmployeeRepository = {
    list: async (orgId, { status, departmentId, search, limit, cursor }) => {
      const terms = search ? search.toLowerCase().split(/\s+/).filter(Boolean) : []
      const mine = employees
        .filter((e) => e.organizationId === orgId)
        .filter((e) => !status || e.status === status)
        .filter((e) => !departmentId || e.departmentId === departmentId)
        .filter((e) => terms.every((t) => [e.firstName, e.lastName, e.employeeNumber].some((f) => f.toLowerCase().includes(t))))
        .sort((a, b) => a.employeeNumber.localeCompare(b.employeeNumber) || a.id.localeCompare(b.id))
      const start = cursor ? mine.findIndex((e) => e.id === cursor) + 1 : 0
      const slice = mine.slice(start, start + limit + 1)
      const page = slice.slice(0, limit)
      return { records: page.map((e) => strip2(withLogin(e))), nextCursor: slice.length > limit ? (page[page.length - 1]?.id ?? null) : null }
    },
    find: async (id, orgId) => {
      const found = employees.find((e) => e.id === id && e.organizationId === orgId)
      return found ? strip2(withLogin(found)) : null
    },
    findConflicts: async (orgId, values, exceptId) => {
      const others = employees.filter((e) => e.organizationId === orgId && e.id !== exceptId)
      return (Object.keys(values) as ('employeeNumber' | 'nationalId' | 'kraPin')[]).filter((field) =>
        others.some((e) => e[field] === values[field]),
      )
    },
    createWithAudit: async (orgId, data, buildAudit) => {
      const created: Stored = { id: nextId(), organizationId: orgId, status: 'ACTIVE', departmentName: null, login: null, ...data }
      employees.push(created)
      buildAudit(strip2(withLogin(created))).forEach(pushAudit)
      return strip2(created)
    },
    updateWithAudit: async (id, orgId, changes, buildAudit) => {
      const found = employees.find((e) => e.id === id && e.organizationId === orgId)
      if (!found) return null
      Object.assign(found, changes)
      buildAudit(strip2(withLogin(found))).forEach(pushAudit)
      return strip2(found)
    },
    setLoginWithAudit: async (id, orgId, userId, buildAudit) => {
      const found = employees.find((e) => e.id === id && e.organizationId === orgId)
      if (!found) return null
      if (userId && employees.some((e) => (e as Stored & { userId?: string }).userId === userId)) {
        throw conflict('This login is already linked to another employee')
      }
      ;(found as Stored & { userId?: string | null }).userId = userId
      buildAudit(strip2(withLogin(found))).forEach(pushAudit)
      return strip2(found)
    },
  }

  const contracts: (ContractRecord & { organizationId: string })[] = []
  const strip3 = ({ organizationId: _o, ...record }: ContractRecord & { organizationId: string }): ContractRecord => record
  const contractRepo: ContractRepository = {
    listForEmployee: async (orgId, employeeId) =>
      contracts
        .filter((c) => c.organizationId === orgId && c.employeeId === employeeId)
        .map(strip3)
        .sort((a, b) => (a.startDate < b.startDate ? 1 : a.startDate > b.startDate ? -1 : 0)),
    find: async (orgId, employeeId, contractId) => {
      const found = contracts.find((c) => c.id === contractId && c.organizationId === orgId && c.employeeId === employeeId)
      return found ? strip3(found) : null
    },
    createWithAudit: async (orgId, employeeId, data, buildAudit) => {
      const created = { id: nextId(), organizationId: orgId, employeeId, ...data }
      contracts.push(created)
      buildAudit(strip3(created)).forEach(pushAudit)
      return strip3(created)
    },
    updateWithAudit: async (orgId, employeeId, contractId, changes, buildAudit) => {
      const found = contracts.find((c) => c.id === contractId && c.organizationId === orgId && c.employeeId === employeeId)
      if (!found) return null
      Object.assign(found, changes)
      buildAudit(strip3(found)).forEach(pushAudit)
      return strip3(found)
    },
  }
  
  const payItems: (PayItemRecord & { organizationId: string })[] = []
  const strip4 = ({ organizationId: _o, ...record }: PayItemRecord & { organizationId: string }): PayItemRecord => record
  const payItemRepo: PayItemRepository = {
    listForEmployee: async (orgId, employeeId) => payItems.filter((p) => p.organizationId === orgId && p.employeeId === employeeId).map(strip4),
    find: async (orgId, employeeId, itemId) => {
      const found = payItems.find((p) => p.id === itemId && p.organizationId === orgId && p.employeeId === employeeId)
      return found ? strip4(found) : null
    },
    createWithAudit: async (orgId, employeeId, data, buildAudit) => {
      const created = { id: nextId(), organizationId: orgId, employeeId, ...data }
      payItems.push(created)
      buildAudit(strip4(created)).forEach(pushAudit)
      return strip4(created)
    },
    reviseWithAudit: async (orgId, employeeId, itemId, change, buildAudit) => {
      const old = payItems.find((p) => p.id === itemId && p.organizationId === orgId && p.employeeId === employeeId && p.effectiveTo === null)
      if (!old) return null
      const previousCopy = strip4({ ...old })
      old.effectiveTo = change.closeOn
      const created = { ...old, id: nextId(), amount: change.amount, effectiveFrom: change.effectiveFrom, effectiveTo: null }
      payItems.push(created)
      buildAudit({ ...previousCopy, effectiveTo: change.closeOn }, strip4(created)).forEach(pushAudit)
      return { previous: strip4(old), current: strip4(created) }
    },
    endWithAudit: async (orgId, employeeId, itemId, effectiveTo, buildAudit) => {
      const found = payItems.find((p) => p.id === itemId && p.organizationId === orgId && p.employeeId === employeeId)
      if (!found) return null
      found.effectiveTo = effectiveTo
      buildAudit(strip4(found)).forEach(pushAudit)
      return strip4(found)
    },
  }

  const payrollInputs: (PayrollInputRecord & { organizationId: string })[] = []
  const strip5 = ({ organizationId: _o, ...record }: PayrollInputRecord & { organizationId: string }): PayrollInputRecord => record
  const payrollInputRepo: PayrollInputRepository = {
    listForPeriod: async (orgId, period, employeeId) =>
      payrollInputs.filter((p) => p.organizationId === orgId && p.period === period && (!employeeId || p.employeeId === employeeId)).map(strip5),
    find: async (orgId, id) => {
      const found = payrollInputs.find((p) => p.id === id && p.organizationId === orgId)
      return found ? strip5(found) : null
    },
    createWithAudit: async (orgId, data, buildAudit) => {
      const employee = employees.find((e) => e.id === data.employeeId)!
      const created = { id: nextId(), organizationId: orgId, employeeNumber: employee.employeeNumber, employeeName: `${employee.firstName} ${employee.lastName}`, ...data }
      payrollInputs.push(created)
      buildAudit(strip5(created)).forEach(pushAudit)
      return strip5(created)
    },
    updateWithAudit: async (orgId, id, changes, buildAudit) => {
      const found = payrollInputs.find((p) => p.id === id && p.organizationId === orgId)
      if (!found) return null
      Object.assign(found, changes)
      buildAudit(strip5(found)).forEach(pushAudit)
      return strip5(found)
    },
    deleteWithAudit: async (orgId, id, buildAudit) => {
      const index = payrollInputs.findIndex((p) => p.id === id && p.organizationId === orgId)
      if (index < 0) return null
      const [removed] = payrollInputs.splice(index, 1)
      buildAudit(strip5(removed!)).forEach(pushAudit)
      return strip5(removed!)
    },
  }

  // Payroll runs, in memory. The database refuses what the service already checks for; here the fake only
  // does what the repository promises: one live run per month, and a step only happens from the steps allowed.
  type StoredRun = PayrollRunDto & { organizationId: string }
  type StoredLine = { runId: string; id: string; line: NewRunLine }
  const payrollRuns: StoredRun[] = []
  const runLines: StoredLine[] = []
  const actorRef = (id: string | null | undefined): ActorRef | null => {
    if (!id) return null
    const user = users.find((u) => u.id === id)!
    return { id: user.id, email: user.email }
  }
  const stripRun = ({ organizationId: _o, ...run }: StoredRun): PayrollRunDto => run
  const lineDto = (s: StoredLine): PayrollRunLineDto => ({
    id: s.id, employeeId: s.line.employeeId, employeeNumber: s.line.employeeNumber, employeeName: s.line.employeeName,
    grossPay: s.line.grossPay, netPay: s.line.netPay, paye: s.line.paye, employerCost: s.line.employerCost,
    errorCount: s.line.errorCount, warningCount: s.line.warningCount, issues: s.line.calculation.issues,
  })
  const findRun = (orgId: string, id: string) => payrollRuns.find((r) => r.id === id && r.organizationId === orgId)
  const payrollRunRepo: PayrollRunRepository = {
    list: async (orgId, f) =>
      payrollRuns
        .filter((r) => r.organizationId === orgId && (!f.status || r.status === f.status) && (!f.period || r.period === f.period))
        .sort((a, b) => (a.period < b.period ? 1 : a.period > b.period ? -1 : 0))
        .map(stripRun),
    find: async (orgId, id) => {
      const run = findRun(orgId, id)
      return run ? stripRun(run) : null
    },
    findLive: async (orgId, period) => {
      const run = payrollRuns.find((r) => r.organizationId === orgId && r.period === period && r.status !== 'CANCELLED')
      return run ? { id: run.id, status: run.status } : null
    },
    create: async (orgId, period, preparedById, buildAudit) => {
      if (payrollRuns.some((r) => r.organizationId === orgId && r.period === period && r.status !== 'CANCELLED')) {
        throw conflict('A payroll run for this month already exists')
      }
      const run: StoredRun = {
        id: nextId(), organizationId: orgId, period, status: 'DRAFT', preparedBy: actorRef(preparedById)!,
        calculatedAt: null, submittedBy: null, submittedAt: null, approvedBy: null, approvedAt: null,
        finalizedBy: null, finalizedAt: null, cancelledBy: null, cancelledAt: null, reason: null, totals: summarizeRun([]),
      }
      payrollRuns.push(run)
      buildAudit(stripRun(run)).forEach(pushAudit)
      return stripRun(run)
    },
    listLines: async (orgId, runId) => (findRun(orgId, runId) ? runLines.filter((l) => l.runId === runId).map(lineDto) : []),
    findLine: async (orgId, runId, employeeId) => {
      const found = findRun(orgId, runId) && runLines.find((l) => l.runId === runId && l.line.employeeId === employeeId)
      return found ? { ...lineDto(found), calculation: found.line.calculation } : null
    },
    loadStoredCalculations: async (orgId, runId) =>
      findRun(orgId, runId) ? runLines.filter((l) => l.runId === runId).map((l) => ({ employeeId: l.line.employeeId, employeeNumber: l.line.employeeNumber, calculation: l.line.calculation })) : [],
    loadCalculationData: async (orgId, period) =>
      employees
        .filter((e) => e.organizationId === orgId && employedDuring(period, e.hireDate, e.terminationDate))
        .sort((a, b) => (a.employeeNumber < b.employeeNumber ? -1 : 1))
        .map((e) => ({
          employeeId: e.id,
          employeeNumber: e.employeeNumber,
          employeeName: `${e.firstName} ${e.lastName}`,
          payItems: payItems.filter((p) => p.employeeId === e.id).map(({ kind, name, amount, isTaxable, effectiveFrom, effectiveTo }) => ({ kind, name, amount, isTaxable, effectiveFrom, effectiveTo })),
          inputs: payrollInputs.filter((i) => i.employeeId === e.id && i.period === period).map(({ kind, description, amount, isTaxable }) => ({ kind, description, amount, isTaxable })),
        })),
    saveCalculation: async (orgId, id, lines, totals, buildAudit) => {
      const run = findRun(orgId, id)
      if (!run || !['DRAFT', 'CALCULATED'].includes(run.status)) return null
      run.status = 'CALCULATED'
      run.calculatedAt = new Date().toISOString()
      run.totals = totals
      for (let i = runLines.length - 1; i >= 0; i--) if (runLines[i]!.runId === id) runLines.splice(i, 1)
      for (const line of lines) runLines.push({ runId: id, id: nextId(), line })
      buildAudit(stripRun(run)).forEach(pushAudit)
      return stripRun(run)
    },
    transition: async (orgId, id, from, patch, buildAudit, options) => {
      const run = findRun(orgId, id)
      if (!run || !from.includes(run.status)) return null
      run.status = patch.status
      const when = (d: Date | null | undefined) => (d ? d.toISOString() : null)
      if ('submittedById' in patch) { run.submittedBy = actorRef(patch.submittedById); run.submittedAt = when(patch.submittedAt) }
      if ('approvedById' in patch) { run.approvedBy = actorRef(patch.approvedById); run.approvedAt = when(patch.approvedAt) }
      if ('finalizedById' in patch) { run.finalizedBy = actorRef(patch.finalizedById); run.finalizedAt = when(patch.finalizedAt) }
      if ('cancelledById' in patch) { run.cancelledBy = actorRef(patch.cancelledById); run.cancelledAt = when(patch.cancelledAt) }
      if ('reason' in patch) run.reason = patch.reason ?? null
      buildAudit(stripRun(run)).forEach(pushAudit)
      if (options?.notify) {
        const plan = options.notify
        if (plan.kind === 'PAYSLIP_READY') {
          // each employee with a login, once per run (the same rule as the database's)
          for (const line of runLines.filter((l) => l.runId === id)) {
            const employee = employees.find((e) => e.id === line.line.employeeId && e.organizationId === orgId)
            const userId = (employee as { userId?: string | null } | undefined)?.userId
            if (!userId || notifications.some((n) => n.userId === userId && n.runId === id && n.kind === 'PAYSLIP_READY')) continue
            notifications.push({ id: nextId(), organizationId: orgId, userId, kind: 'PAYSLIP_READY', period: run.period, runId: id, employeeId: employee!.id, readAt: null, createdAt: new Date().toISOString() })
          }
        } else {
          // the same shared rule as the real code decides who is told
          const inThisOrganization = users.filter((u) => u.organizationId === orgId).map((u) => ({ id: u.id, role: u.role, isActive: u.isActive }))
          for (const userId of selectRunRecipients(plan, inThisOrganization)) {
            notifications.push({ id: nextId(), organizationId: orgId, userId, kind: plan.kind, period: run.period, runId: id, employeeId: null, readAt: null, createdAt: new Date().toISOString() })
          }
        }
      }
      return stripRun(run)
    },
  }

  // Payslips and reports, in memory: the same questions the real repository answers, answered from the fakes above
  const reportsRepo: ReportsRepository = {
    findRun: async (orgId, runId) => {
      const run = findRun(orgId, runId)
      return run ? { id: run.id, period: run.period, status: run.status, finalizedAt: run.finalizedAt } : null
    },
    findEmployerDetails: async () => ({ name: 'UrbanLink Logistics Ltd', kraPin: 'P051234567X' }),
    findEmployeeByUser: async (orgId, userId) => {
      const employee = employees.find((e) => e.organizationId === orgId && (e as { userId?: string | null }).userId === userId)
      return employee ? { id: employee.id } : null
    },
    findEmployeeIdentity: async (orgId, employeeId) => {
      const employee = employees.find((e) => e.id === employeeId && e.organizationId === orgId)
      return employee ? { id: employee.id, number: employee.employeeNumber, name: `${employee.firstName} ${employee.lastName}` } : null
    },
    findPayslipSource: async (orgId, runId, employeeId) => {
      const line = findRun(orgId, runId) && runLines.find((l) => l.runId === runId && l.line.employeeId === employeeId)
      if (!line) return null
      const employee = employees.find((e) => e.id === employeeId && e.organizationId === orgId)
      return {
        employee: {
          id: employeeId, number: line.line.employeeNumber, name: line.line.employeeName, jobTitle: employee?.jobTitle ?? null, department: null,
          kraPin: employee?.kraPin ?? null, nssfNumber: employee?.nssfNumber ?? null, shaNumber: employee?.shaNumber ?? null,
        },
        calculation: line.line.calculation,
      }
    },
    listFinalizedForEmployee: async (orgId, employeeId) =>
      payrollRuns
        .filter((r) => r.organizationId === orgId && r.status === 'FINALIZED')
        .sort((a, b) => (a.period < b.period ? 1 : a.period > b.period ? -1 : 0))
        .flatMap((run) => {
          const line = runLines.find((l) => l.runId === run.id && l.line.employeeId === employeeId)
          return line ? [{ runId: run.id, employeeId, period: run.period, grossPay: line.line.grossPay, netPay: line.line.netPay, finalizedAt: run.finalizedAt! }] : []
        }),
    loadReportLines: async (orgId, runId) =>
      findRun(orgId, runId)
        ? runLines
            .filter((l) => l.runId === runId)
            .sort((a, b) => (a.line.employeeNumber < b.line.employeeNumber ? -1 : 1))
            .map((l) => {
              const employee = employees.find((e) => e.id === l.line.employeeId)
              return {
                employeeNumber: l.line.employeeNumber, employeeName: l.line.employeeName,
                kraPin: employee?.kraPin ?? null, nssfNumber: employee?.nssfNumber ?? null, shaNumber: employee?.shaNumber ?? null,
                calculation: l.line.calculation,
              }
            })
        : [],
    loadYear: async (orgId, employeeId, year) =>
      payrollRuns
        .filter((r) => r.organizationId === orgId && r.status === 'FINALIZED' && r.period.startsWith(`${year}-`))
        .sort((a, b) => (a.period < b.period ? -1 : 1))
        .flatMap((run) => {
          const line = runLines.find((l) => l.runId === run.id && l.line.employeeId === employeeId)
          return line ? [{ period: run.period, calculation: line.line.calculation }] : []
        }),
  }

  // Notifications, in memory: the same questions the real repository answers
  type StoredNotification = NotificationRow & { organizationId: string; userId: string }
  const notifications: StoredNotification[] = []
  const stripNotification = ({ organizationId: _o, userId: _u, ...row }: StoredNotification): NotificationRow => row
  const ownNotifications = (orgId: string, userId: string) => notifications.filter((n) => n.organizationId === orgId && n.userId === userId)
  const notificationRepo: NotificationRepository = {
    listForUser: async (orgId, userId, limit) =>
      ownNotifications(orgId, userId)
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : a.id < b.id ? 1 : -1))
        .slice(0, limit)
        .map(stripNotification),
    countUnread: async (orgId, userId) => ownNotifications(orgId, userId).filter((n) => !n.readAt).length,
    findForUser: async (orgId, userId, id) => {
      const found = ownNotifications(orgId, userId).find((n) => n.id === id)
      return found ? stripNotification(found) : null
    },
    markRead: async (orgId, userId, id) => {
      const found = ownNotifications(orgId, userId).find((n) => n.id === id)
      if (!found) return null
      if (!found.readAt) found.readAt = new Date().toISOString()
      return stripNotification(found)
    },
    markAllRead: async (orgId, userId) => {
      const unread = ownNotifications(orgId, userId).filter((n) => !n.readAt)
      for (const n of unread) n.readAt = new Date().toISOString()
      return unread.length
    },
  }

  // The email outbox as an administrator sees it, in memory
  type StoredEmail = FailedEmailDto & { organizationId: string; status: EmailStatus; nextAttemptAt: string | null }
  const emailOutbox: StoredEmail[] = []
  const emailAdminRepo: EmailAdminRepository = {
    summary: async (orgId) => {
      const own = emailOutbox.filter((e) => e.organizationId === orgId)
      const counts = Object.fromEntries(EMAIL_STATUSES.map((s) => [s, own.filter((e) => e.status === s).length])) as Record<EmailStatus, number>
      const failed = own
        .filter((e) => e.status === 'FAILED')
        .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : a.id < b.id ? 1 : -1))
        .slice(0, 20)
        .map(({ organizationId: _o, status: _s, nextAttemptAt: _n, ...dto }) => dto)
      return { counts, failed }
    },
    retryFailed: async (orgId, id, now) => {
      const found = emailOutbox.find((e) => e.id === id && e.organizationId === orgId && e.status === 'FAILED')
      if (!found) return false
      Object.assign(found, { status: 'PENDING', attempts: 0, nextAttemptAt: now.toISOString() })
      return true
    },
  }

  return { users, auditRows, userRepo, auditRepo, organizations, organizationRepo, departments, departmentRepo, employees, employeeRepo, contracts, contractRepo, payItems, payItemRepo, payrollInputs, payrollInputRepo, payrollRuns, runLines, payrollRunRepo, reportsRepo, notifications, notificationRepo, emailOutbox, emailAdminRepo }
}

export function createHarness(initial: UserRecord[], overrides: Partial<AppDeps> = {}) {
  const fakes = createFakes(initial)
  const tokens = createTokenService(SECRET, 60)
  const deps: AppDeps = {
    checkDatabase: async () => {},
    auth: createAuthService({ users: fakes.userRepo, tokens, audit: fakes.auditRepo }),
    tokens,
    users: fakes.userRepo,
    userService: createUserService({ users: fakes.userRepo }),
    audit: fakes.auditRepo,
    organization: createOrganizationService({ organizations: fakes.organizationRepo }),
    departments: createDepartmentService({ departments: fakes.departmentRepo }),
    employees: createEmployeeService({ employees: fakes.employeeRepo, departments: fakes.departmentRepo, users: fakes.userRepo }),
    contracts: createContractService({ contracts: fakes.contractRepo, employees: fakes.employeeRepo, today: () => TODAY }),
    payItems: createPayItemService({ payItems: fakes.payItemRepo, employees: fakes.employeeRepo, today: () => TODAY }),
    payrollInputs: createPayrollInputService({ inputs: fakes.payrollInputRepo, employees: fakes.employeeRepo, payItems: fakes.payItemRepo, runs: fakes.payrollRunRepo }),
    payrollRuns: createPayrollRunService({ runs: fakes.payrollRunRepo, today: () => TODAY }),
    reports: createReportsService({ reports: fakes.reportsRepo, audit: fakes.auditRepo }),
    notifications: createNotificationService({ notifications: fakes.notificationRepo }),
    emailAdmin: createEmailAdminService({ emails: fakes.emailAdminRepo, audit: fakes.auditRepo, now: () => new Date('2026-11-14T10:00:00.000Z') }),
    payrollPreview: createPayrollPreviewService({ employees: fakes.employeeRepo, payItems: fakes.payItemRepo, inputs: fakes.payrollInputRepo }),
    ...overrides,
  }
  return {
    ...fakes,
    tokens,
    app: createApp(deps),
    // Mint a token straight from the token service (no password needed)
    bearer: async (u: UserRecord) =>
      `Bearer ${await tokens.sign({ userId: u.id, organizationId: u.organizationId, role: u.role })}`,
  }
}
