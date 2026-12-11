import type { Prisma } from '@payroll/database'

// When a payroll run is finalized, every employee in it who has a login gets a "your payslip is ready" notification.
// It runs INSIDE the transaction that finalizes the run, so a finalized run can never be missing its notifications,
// and a notification can never exist for a run that was not finalized.
//
// Running it twice is harmless: the database allows one such notification per person per run, and the second
// attempt simply creates nothing. That is what will let email, later, be sent from a retried job without anyone
// receiving two.
//
// Returns how many were created. An employee with no linked login has nobody to tell, and is skipped.
export async function createPayslipReadyNotifications(tx: Prisma.TransactionClient, organizationId: string, runId: string): Promise<number> {
  const lines = await tx.payrollRunLine.findMany({ where: { runId, run: { organizationId } }, select: { employeeId: true } })
  const employees = await tx.employee.findMany({
    where: { organizationId, id: { in: lines.map((line) => line.employeeId) }, userId: { not: null } },
    select: { id: true, userId: true },
  })
  const created = await tx.notification.createMany({
    data: employees.map((employee) => ({ organizationId, userId: employee.userId!, kind: 'PAYSLIP_READY' as const, runId, employeeId: employee.id })),
    skipDuplicates: true,
  })
  return created.count
}