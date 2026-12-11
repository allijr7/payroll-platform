import type { Db, Prisma } from '@payroll/database'
import {
  periodEnd,
  periodStart,
  type ActorRef,
  type EngineInput,
  type PayItemKind,
  type PayrollResult,
  type PayrollRunDto,
  type PayrollRunLineDto,
  type PayrollRunStatus,
  type RunTotals,
  type RunNotificationPlan,
} from '@payroll/contracts'
import { conflict } from '../errors/app-error.js'
import { toAuditRow, type AuditEntry } from '../audit/audit.repository.js'
import { day, toDate } from '../lib/dates.js'
import { violatesConstraint } from '../lib/db-errors.js'
import { createRunNotifications } from '../notifications/run-events.js'

export interface RunFilter {
  status?: PayrollRunStatus
  period?: string
}

// One employee's finished calculation, ready to be stored as a frozen line of the run
export interface NewRunLine {
  employeeId: string
  employeeNumber: string
  employeeName: string
  calculation: PayrollResult
  grossPay: string
  netPay: string
  paye: string
  employerCost: string
  errorCount: number
  warningCount: number
}

// Everything the engine needs to work out one employee's month
export interface EmployeeCalculationData {
  employeeId: string
  employeeNumber: string
  employeeName: string
  payItems: { kind: PayItemKind; name: string; amount: string; isTaxable: boolean; effectiveFrom: string; effectiveTo: string | null }[]
  inputs: EngineInput[]
}

export interface StoredCalculation {
  employeeId: string
  employeeNumber: string
  calculation: PayrollResult
}

// What a step changes on the run itself. Anything left out stays as it is; null clears it.
export interface RunPatch {
  status: PayrollRunStatus
  submittedById?: string | null
  submittedAt?: Date | null
  approvedById?: string | null
  approvedAt?: Date | null
  finalizedById?: string | null
  finalizedAt?: Date | null
  cancelledById?: string | null
  cancelledAt?: Date | null
  reason?: string | null
}

// Every method is scoped to one organization
export interface PayrollRunRepository {
  list(organizationId: string, filter: RunFilter): Promise<PayrollRunDto[]>
  find(organizationId: string, id: string): Promise<PayrollRunDto | null>
  // The run that currently holds a month (not cancelled), if any
  findLive(organizationId: string, period: string): Promise<{ id: string; status: PayrollRunStatus } | null>
  create(organizationId: string, period: string, preparedById: string, buildAudit: (run: PayrollRunDto) => AuditEntry[]): Promise<PayrollRunDto>
  listLines(organizationId: string, runId: string): Promise<PayrollRunLineDto[]>
  findLine(organizationId: string, runId: string, employeeId: string): Promise<(PayrollRunLineDto & { calculation: PayrollResult }) | null>
  loadStoredCalculations(organizationId: string, runId: string): Promise<StoredCalculation[]>
  // Everyone employed in the month, with their pay items and that month's inputs
  loadCalculationData(organizationId: string, period: string): Promise<EmployeeCalculationData[]>
  // Replaces the run's lines and totals with a fresh calculation. Null if the run is no longer draft or calculated.
  saveCalculation(
    organizationId: string,
    id: string,
    lines: NewRunLine[],
    totals: RunTotals,
    buildAudit: (run: PayrollRunDto) => AuditEntry[],
  ): Promise<PayrollRunDto | null>
  // Moves the run on, but only if it is still in one of the `from` steps. Null if someone got there first.
  transition(
    organizationId: string,
    id: string,
    from: readonly PayrollRunStatus[],
    patch: RunPatch,
    buildAudit: (run: PayrollRunDto) => AuditEntry[],
    options?: { notify?: RunNotificationPlan }, // who to tell about this step, inside the same transaction
  ): Promise<PayrollRunDto | null>
}

const people = { select: { id: true, email: true } } as const
const withPeople = { preparedBy: people, submittedBy: people, approvedBy: people, finalizedBy: people, cancelledBy: people } as const

type Money = { toFixed: (digits: number) => string }
interface RunRow {
  id: string
  period: Date
  status: PayrollRunStatus
  preparedBy: ActorRef
  calculatedAt: Date | null
  submittedBy: ActorRef | null
  submittedAt: Date | null
  approvedBy: ActorRef | null
  approvedAt: Date | null
  finalizedBy: ActorRef | null
  finalizedAt: Date | null
  cancelledBy: ActorRef | null
  cancelledAt: Date | null
  reason: string | null
  employeeCount: number
  errorCount: number
  warningCount: number
  totalGross: Money
  totalNet: Money
  totalPaye: Money
  totalEmployerCost: Money
}

const iso = (value: Date | null) => (value ? value.toISOString() : null)

const toDto = (row: RunRow): PayrollRunDto => ({
  id: row.id,
  period: day(row.period)!.slice(0, 7),
  status: row.status,
  preparedBy: row.preparedBy,
  calculatedAt: iso(row.calculatedAt),
  submittedBy: row.submittedBy,
  submittedAt: iso(row.submittedAt),
  approvedBy: row.approvedBy,
  approvedAt: iso(row.approvedAt),
  finalizedBy: row.finalizedBy,
  finalizedAt: iso(row.finalizedAt),
  cancelledBy: row.cancelledBy,
  cancelledAt: iso(row.cancelledAt),
  reason: row.reason,
  totals: {
    employeeCount: row.employeeCount,
    errorCount: row.errorCount,
    warningCount: row.warningCount,
    totalGross: row.totalGross.toFixed(2),
    totalNet: row.totalNet.toFixed(2),
    totalPaye: row.totalPaye.toFixed(2),
    totalEmployerCost: row.totalEmployerCost.toFixed(2),
  },
})

interface LineRow {
  id: string
  employeeId: string
  employeeNumber: string
  employeeName: string
  grossPay: Money
  netPay: Money
  paye: Money
  employerCost: Money
  errorCount: number
  warningCount: number
  calculation: unknown
}

const toLineDto = (row: LineRow): PayrollRunLineDto => ({
  id: row.id,
  employeeId: row.employeeId,
  employeeNumber: row.employeeNumber,
  employeeName: row.employeeName,
  grossPay: row.grossPay.toFixed(2),
  netPay: row.netPay.toFixed(2),
  paye: row.paye.toFixed(2),
  employerCost: row.employerCost.toFixed(2),
  errorCount: row.errorCount,
  warningCount: row.warningCount,
  issues: (row.calculation as PayrollResult).issues ?? [],
})

// The database refuses some things with a rule of its own (see payroll-runs-rules.sql). The service checks first
// and gives a friendly reason, so reaching here means two people raced, or the app has a bug: either way the
// database is the final word, and this turns its refusal into a plain message.
function mapRunError(error: unknown): unknown {
  if (violatesConstraint(error, 'payroll_runs_one_live_run_per_period', '23505')) return conflict('A payroll run for this month already exists')
  if (violatesConstraint(error, 'approver_not_preparer') || violatesConstraint(error, 'finalizer_not_preparer')) {
    return conflict('The person who prepared or submitted a payroll run cannot approve or finalize it')
  }
  if (violatesConstraint(error, 'payroll_run_finalized')) return conflict('A finalized payroll run cannot be changed')
  if (violatesConstraint(error, 'payroll_run_locked')) return conflict('A submitted payroll run cannot be changed')
  if (violatesConstraint(error, 'payroll_run_bad_step') || violatesConstraint(error, 'payroll_runs_')) {
    return conflict('This payroll run cannot move to that step right now')
  }
  return error
}

export function createPayrollRunRepository(db: Db): PayrollRunRepository {
  return {
    async list(organizationId, filter) {
      const rows = await db.payrollRun.findMany({
        where: {
          organizationId,
          ...(filter.status && { status: filter.status }),
          ...(filter.period && { period: toDate(periodStart(filter.period))! }),
        },
        include: withPeople,
        orderBy: [{ period: 'desc' }, { createdAt: 'desc' }],
      })
      return rows.map(toDto)
    },

    async find(organizationId, id) {
      const row = await db.payrollRun.findFirst({ where: { id, organizationId }, include: withPeople })
      return row ? toDto(row) : null
    },

    async findLive(organizationId, period) {
      return db.payrollRun.findFirst({
        where: { organizationId, period: toDate(periodStart(period))!, status: { not: 'CANCELLED' } },
        select: { id: true, status: true },
      })
    },

    async create(organizationId, period, preparedById, buildAudit) {
      try {
        return await db.$transaction(async (tx) => {
          const created = toDto(
            await tx.payrollRun.create({
              data: { organizationId, period: toDate(periodStart(period))!, preparedById },
              include: withPeople,
            }),
          )
          await tx.auditLog.createMany({ data: buildAudit(created).map(toAuditRow) })
          return created
        })
      } catch (error) {
        throw mapRunError(error)
      }
    },

    async listLines(organizationId, runId) {
      const rows = await db.payrollRunLine.findMany({
        where: { runId, run: { organizationId } },
        orderBy: { employeeNumber: 'asc' },
      })
      return rows.map(toLineDto)
    },

    async findLine(organizationId, runId, employeeId) {
      const row = await db.payrollRunLine.findFirst({ where: { runId, employeeId, run: { organizationId } } })
      return row ? { ...toLineDto(row), calculation: row.calculation as unknown as PayrollResult } : null
    },

    async loadStoredCalculations(organizationId, runId) {
      const rows = await db.payrollRunLine.findMany({
        where: { runId, run: { organizationId } },
        select: { employeeId: true, employeeNumber: true, calculation: true },
      })
      return rows.map((row) => ({ employeeId: row.employeeId, employeeNumber: row.employeeNumber, calculation: row.calculation as unknown as PayrollResult }))
    },

    async loadCalculationData(organizationId, period) {
      const employees = await db.employee.findMany({
        where: {
          organizationId,
          hireDate: { lte: toDate(periodEnd(period))! },
          OR: [{ terminationDate: null }, { terminationDate: { gte: toDate(periodStart(period))! } }],
        },
        orderBy: { employeeNumber: 'asc' },
        select: { id: true, employeeNumber: true, firstName: true, lastName: true },
      })
      const ids = employees.map((e) => e.id)
      const [items, inputs] = await Promise.all([
        db.payItem.findMany({ where: { organizationId, employeeId: { in: ids } } }),
        db.payrollInput.findMany({ where: { organizationId, employeeId: { in: ids }, period: toDate(periodStart(period))! }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
      ])
      return employees.map((employee) => ({
        employeeId: employee.id,
        employeeNumber: employee.employeeNumber,
        employeeName: `${employee.firstName} ${employee.lastName}`,
        payItems: items
          .filter((item) => item.employeeId === employee.id)
          .map((item) => ({
            kind: item.kind,
            name: item.name,
            amount: item.amount.toFixed(2),
            isTaxable: item.isTaxable,
            effectiveFrom: day(item.effectiveFrom)!,
            effectiveTo: day(item.effectiveTo),
          })),
        inputs: inputs
          .filter((input) => input.employeeId === employee.id)
          .map((input) => ({ kind: input.kind, description: input.description, amount: input.amount.toFixed(2), isTaxable: input.isTaxable })),
      }))
    },

    async saveCalculation(organizationId, id, lines, totals, buildAudit) {
      try {
        return await db.$transaction(async (tx) => {
          // Only a draft or calculated run can be calculated. If it has moved on, nothing here changes.
          const updated = await tx.payrollRun.updateMany({
            where: { id, organizationId, status: { in: ['DRAFT', 'CALCULATED'] } },
            data: {
              status: 'CALCULATED',
              calculatedAt: new Date(),
              employeeCount: totals.employeeCount,
              errorCount: totals.errorCount,
              warningCount: totals.warningCount,
              totalGross: totals.totalGross,
              totalNet: totals.totalNet,
              totalPaye: totals.totalPaye,
              totalEmployerCost: totals.totalEmployerCost,
            },
          })
          if (updated.count === 0) return null

          await tx.payrollRunLine.deleteMany({ where: { runId: id } })
          await tx.payrollRunLine.createMany({
            data: lines.map((line) => ({
              runId: id,
              employeeId: line.employeeId,
              employeeNumber: line.employeeNumber,
              employeeName: line.employeeName,
              grossPay: line.grossPay,
              netPay: line.netPay,
              paye: line.paye,
              employerCost: line.employerCost,
              errorCount: line.errorCount,
              warningCount: line.warningCount,
              calculation: line.calculation as unknown as Prisma.InputJsonValue,
            })),
          })

          const run = toDto(await tx.payrollRun.findUniqueOrThrow({ where: { id }, include: withPeople }))
          await tx.auditLog.createMany({ data: buildAudit(run).map(toAuditRow) })
          return run
        })
      } catch (error) {
        throw mapRunError(error)
      }
    },

    async transition(organizationId, id, from, patch, buildAudit, options) {
      try {
        return await db.$transaction(async (tx) => {
          const result = await tx.payrollRun.updateMany({
            where: { id, organizationId, status: { in: [...from] } },
            data: patch,
          })
          if (result.count === 0) return null
          const run = toDto(await tx.payrollRun.findUniqueOrThrow({ where: { id }, include: withPeople }))
          await tx.auditLog.createMany({ data: buildAudit(run).map(toAuditRow) })
          // In the same transaction as the step itself, so the two always happen together or not at all
          if (options?.notify) await createRunNotifications(tx, organizationId, id, options.notify)
          return run
        })
      } catch (error) {
        throw mapRunError(error)
      }
    },
  }
}