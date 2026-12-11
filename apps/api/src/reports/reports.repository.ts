import type { Db } from '@payroll/database'
import type { PayrollResult, PayrollRunStatus, PayslipEmployee, PayslipEmployer, PayslipSummaryDto, ReportLine } from '@payroll/contracts'
import { day, toDate } from '../lib/dates.js'

export interface RunInfo {
  id: string
  period: string // "2026-10"
  status: PayrollRunStatus
  finalizedAt: string | null
}

export interface PayslipSource {
  employee: PayslipEmployee
  calculation: PayrollResult
}

// Everything the payslips and reports read. All of it is scoped to one organization, and none of it changes anything.
export interface ReportsRepository {
  findRun(organizationId: string, runId: string): Promise<RunInfo | null>
  findEmployerDetails(organizationId: string): Promise<PayslipEmployer>
  // Which employee a login belongs to, if it has been linked to one
  findEmployeeByUser(organizationId: string, userId: string): Promise<{ id: string } | null>
  findEmployeeIdentity(organizationId: string, employeeId: string): Promise<{ id: string; number: string; name: string } | null>
  // One employee's payslip: the frozen calculation from the run, and who the employee is
  findPayslipSource(organizationId: string, runId: string, employeeId: string): Promise<PayslipSource | null>
  // The payslips of one employee, newest month first. Only finalized runs.
  listFinalizedForEmployee(organizationId: string, employeeId: string): Promise<PayslipSummaryDto[]>
  // Everyone in a run, with the identification numbers the statutory schedules need
  loadReportLines(organizationId: string, runId: string): Promise<ReportLine[]>
  // One employee's finalized months in a calendar year (for a P9)
  loadYear(organizationId: string, employeeId: string, year: string): Promise<{ period: string; calculation: PayrollResult }[]>
}

const iso = (value: Date | null) => (value ? value.toISOString() : null)

export function createReportsRepository(db: Db): ReportsRepository {
  return {
    async findRun(organizationId, runId) {
      const run = await db.payrollRun.findFirst({ where: { id: runId, organizationId }, select: { id: true, period: true, status: true, finalizedAt: true } })
      return run ? { id: run.id, period: day(run.period)!.slice(0, 7), status: run.status, finalizedAt: iso(run.finalizedAt) } : null
    },

    async findEmployerDetails(organizationId) {
      const org = await db.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true, kraPin: true } })
      return { name: org.name, kraPin: org.kraPin }
    },

    async findEmployeeByUser(organizationId, userId) {
      return db.employee.findFirst({ where: { organizationId, userId }, select: { id: true } })
    },

    async findEmployeeIdentity(organizationId, employeeId) {
      const employee = await db.employee.findFirst({ where: { id: employeeId, organizationId }, select: { id: true, employeeNumber: true, firstName: true, lastName: true } })
      return employee ? { id: employee.id, number: employee.employeeNumber, name: `${employee.firstName} ${employee.lastName}` } : null
    },

    async findPayslipSource(organizationId, runId, employeeId) {
      const line = await db.payrollRunLine.findFirst({
        where: { runId, employeeId, run: { organizationId } },
        select: { employeeNumber: true, employeeName: true, calculation: true },
      })
      if (!line) return null
      const employee = await db.employee.findFirst({
        where: { id: employeeId, organizationId },
        select: { jobTitle: true, kraPin: true, nssfNumber: true, shaNumber: true, department: { select: { name: true } } },
      })
      return {
        // The name and number are as they were when the run was calculated; the rest is as it is on file now
        employee: {
          id: employeeId,
          number: line.employeeNumber,
          name: line.employeeName,
          jobTitle: employee?.jobTitle ?? null,
          department: employee?.department?.name ?? null,
          kraPin: employee?.kraPin ?? null,
          nssfNumber: employee?.nssfNumber ?? null,
          shaNumber: employee?.shaNumber ?? null,
        },
        calculation: line.calculation as unknown as PayrollResult,
      }
    },

    async listFinalizedForEmployee(organizationId, employeeId) {
      const rows = await db.payrollRunLine.findMany({
        where: { employeeId, run: { organizationId, status: 'FINALIZED' } },
        select: { grossPay: true, netPay: true, run: { select: { id: true, period: true, finalizedAt: true } } },
        orderBy: { run: { period: 'desc' } },
      })
      return rows.map((row) => ({
        runId: row.run.id,
        employeeId,
        period: day(row.run.period)!.slice(0, 7),
        grossPay: row.grossPay.toFixed(2),
        netPay: row.netPay.toFixed(2),
        finalizedAt: iso(row.run.finalizedAt)!,
      }))
    },

    async loadReportLines(organizationId, runId) {
      const lines = await db.payrollRunLine.findMany({
        where: { runId, run: { organizationId } },
        orderBy: { employeeNumber: 'asc' },
        select: { employeeId: true, employeeNumber: true, employeeName: true, calculation: true },
      })
      const employees = await db.employee.findMany({
        where: { organizationId, id: { in: lines.map((l) => l.employeeId) } },
        select: { id: true, kraPin: true, nssfNumber: true, shaNumber: true },
      })
      const byId = new Map(employees.map((e) => [e.id, e]))
      return lines.map((line) => {
        const employee = byId.get(line.employeeId)
        return {
          employeeNumber: line.employeeNumber,
          employeeName: line.employeeName,
          kraPin: employee?.kraPin ?? null,
          nssfNumber: employee?.nssfNumber ?? null,
          shaNumber: employee?.shaNumber ?? null,
          calculation: line.calculation as unknown as PayrollResult,
        }
      })
    },

    async loadYear(organizationId, employeeId, year) {
      const rows = await db.payrollRunLine.findMany({
        where: {
          employeeId,
          run: { organizationId, status: 'FINALIZED', period: { gte: toDate(`${year}-01-01`)!, lte: toDate(`${year}-12-01`)! } },
        },
        select: { calculation: true, run: { select: { period: true } } },
        orderBy: { run: { period: 'asc' } },
      })
      return rows.map((row) => ({ period: day(row.run.period)!.slice(0, 7), calculation: row.calculation as unknown as PayrollResult }))
    },
  }
}