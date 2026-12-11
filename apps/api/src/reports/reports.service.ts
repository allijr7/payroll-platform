import {
  buildHousingLevySchedule,
  buildNssfSchedule,
  buildP9,
  buildPayeSchedule,
  buildPayslip,
  buildRegister,
  buildShifSchedule,
  buildStatutorySummary,
  can,
  canViewReport,
  p9FileName,
  payslipFileName,
  reportFileName,
  tableToCsv,
  type PayslipDto,
  type PayslipSummaryDto,
  type ReportKind,
  type ReportTable,
  type StatutorySummary,
  type UserRole,
} from '@payroll/contracts'
import { conflict, forbidden, notFound } from '../errors/app-error.js'
import type { AuditRepository } from '../audit/audit.repository.js'
import { renderPayslipPdf } from './payslip-pdf.js'
import type { ReportsRepository } from './reports.repository.js'

type Actor = { userId: string; organizationId: string; role: UserRole }
export type TableKind = Exclude<ReportKind, 'p9'>

export interface RunReference {
  id: string
  period: string
  finalizedAt: string
}

export function createReportsService({
  reports,
  audit,
  renderPayslip = renderPayslipPdf,
}: {
  reports: ReportsRepository
  audit: AuditRepository
  renderPayslip?: (payslip: PayslipDto) => Promise<Buffer> // replaced in tests that do not need a real PDF
}) {
  // Reports and payslips only ever come from a finalized run: what was approved and locked
  async function finalizedRun(actor: Actor, runId: string): Promise<RunReference> {
    const run = await reports.findRun(actor.organizationId, runId)
    if (!run) throw notFound('Payroll run not found')
    if (run.status !== 'FINALIZED' || !run.finalizedAt) throw conflict('Reports are available once the payroll run is finalized.')
    return { id: run.id, period: run.period, finalizedAt: run.finalizedAt }
  }

  // Downloads are logged, because what they contain is sensitive: who took what, never the amounts in it
  const logExport = (actor: Actor, action: 'payslip.downloaded' | 'report.exported', entityType: string, entityId: string | null, metadata: Record<string, unknown>, ip?: string | null) =>
    audit.record({ organizationId: actor.organizationId, actorUserId: actor.userId, action, entityType, entityId, metadata, ipAddress: ip ?? null })

  // ---- payslips -------------------------------------------------------------------------------------

  // An employee's own payslips. A login that has not been linked to an employee record simply has none, and says so.
  async function myPayslips(actor: Actor): Promise<{ linked: boolean; payslips: PayslipSummaryDto[] }> {
    const employee = await reports.findEmployeeByUser(actor.organizationId, actor.userId)
    if (!employee) return { linked: false, payslips: [] }
    return { linked: true, payslips: await reports.listFinalizedForEmployee(actor.organizationId, employee.id) }
  }

  // Your own payslip, or anyone's if you are payroll staff. To everyone else someone else's payslip does not exist:
  // the answer is the same "not found" whether it is there or not, so nobody can find out whose payslips exist.
  async function payslip(actor: Actor, runId: string, employeeId: string): Promise<PayslipDto> {
    const canAny = can(actor.role, 'payslip:read-any')
    if (!canAny && !can(actor.role, 'payslip:read-own')) throw forbidden()
    if (!canAny) {
      const own = await reports.findEmployeeByUser(actor.organizationId, actor.userId)
      if (!own || own.id !== employeeId) throw notFound('Payslip not found')
    }

    const run = await reports.findRun(actor.organizationId, runId)
    if (!run) throw notFound('Payslip not found')
    if (run.status !== 'FINALIZED' || !run.finalizedAt) {
      // Payroll staff are told why; an employee is simply told there is nothing yet
      throw canAny ? conflict('Payslips are available once the payroll run is finalized.') : notFound('Payslip not found')
    }

    const source = await reports.findPayslipSource(actor.organizationId, runId, employeeId)
    if (!source) throw notFound('Payslip not found')
    const employer = await reports.findEmployerDetails(actor.organizationId)
    return buildPayslip({ run: { id: run.id, period: run.period, finalizedAt: run.finalizedAt }, employer, employee: source.employee, calculation: source.calculation })
  }

  async function payslipPdf(actor: Actor, runId: string, employeeId: string, ip?: string | null): Promise<{ fileName: string; pdf: Buffer }> {
    const slip = await payslip(actor, runId, employeeId)
    const pdf = await renderPayslip(slip)
    await logExport(actor, 'payslip.downloaded', 'Payslip', runId, { employeeId, period: slip.period }, ip)
    return { fileName: payslipFileName(slip.employee.number, slip.period), pdf }
  }

  // ---- reports on a finalized run -----------------------------------------------------------------

  function requireReport(actor: Actor, kind: ReportKind) {
    if (!canViewReport(actor.role, kind)) throw forbidden('You do not have permission to see this report.')
  }

  async function summary(actor: Actor, runId: string): Promise<{ run: RunReference; summary: StatutorySummary }> {
    if (!can(actor.role, 'report:read')) throw forbidden('You do not have permission to see reports.')
    const run = await finalizedRun(actor, runId)
    return { run, summary: buildStatutorySummary(run.period, await reports.loadReportLines(actor.organizationId, runId)) }
  }

  const BUILDERS: Record<TableKind, (period: string, lines: Awaited<ReturnType<ReportsRepository['loadReportLines']>>) => ReportTable> = {
    register: buildRegister,
    paye: buildPayeSchedule,
    nssf: buildNssfSchedule,
    shif: buildShifSchedule,
    'housing-levy': buildHousingLevySchedule,
  }

  async function table(actor: Actor, runId: string, kind: TableKind): Promise<{ run: RunReference; table: ReportTable }> {
    requireReport(actor, kind)
    const run = await finalizedRun(actor, runId)
    return { run, table: BUILDERS[kind](run.period, await reports.loadReportLines(actor.organizationId, runId)) }
  }

  async function csv(actor: Actor, runId: string, kind: TableKind, ip?: string | null): Promise<{ fileName: string; csv: string }> {
    const { run, table: built } = await table(actor, runId, kind)
    await logExport(actor, 'report.exported', 'Report', runId, { kind, period: run.period }, ip)
    return { fileName: reportFileName(kind, run.period), csv: tableToCsv(built) }
  }

  // ---- P9 ---------------------------------------------------------------------------------------------

  async function p9(actor: Actor, employeeId: string, year: string): Promise<{ employee: { id: string; number: string; name: string }; table: ReportTable }> {
    requireReport(actor, 'p9')
    const employee = await reports.findEmployeeIdentity(actor.organizationId, employeeId)
    if (!employee) throw notFound('Employee not found')
    return { employee, table: buildP9(year, await reports.loadYear(actor.organizationId, employeeId, year)) }
  }

  async function p9Csv(actor: Actor, employeeId: string, year: string, ip?: string | null): Promise<{ fileName: string; csv: string }> {
    const { employee, table: built } = await p9(actor, employeeId, year)
    await logExport(actor, 'report.exported', 'Report', employee.id, { kind: 'p9', year }, ip)
    return { fileName: p9FileName(employee.number, year), csv: tableToCsv(built) }
  }

  return { myPayslips, payslip, payslipPdf, summary, table, csv, p9, p9Csv }
}

export type ReportsService = ReturnType<typeof createReportsService>