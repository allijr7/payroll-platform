import {
  calculatePayroll,
  employedDuring,
  FIRST_SUPPORTED_PERIOD,
  isSupportedPeriod,
  periodEnd,
  type PayrollResult,
} from '@payroll/contracts'
import { AppError, notFound } from '../errors/app-error.js'
import type { EmployeeRepository } from '../employees/employees.repository.js'
import type { PayItemRepository } from '../pay-items/pay-items.repository.js'
import type { PayrollInputRepository } from '../payroll-inputs/payroll-inputs.repository.js'

type Actor = { userId: string; organizationId: string }

const invalid = (path: string, message: string) => new AppError(400, 'VALIDATION_ERROR', 'Invalid request', [{ path, message }])

// Works out what one employee would be paid for one month, from the pay and inputs on file. It only READS:
// nothing is saved, so it can be asked as often as you like. (Payroll runs, which do save, come later.)
export function createPayrollPreviewService({
  employees,
  payItems,
  inputs,
}: {
  employees: EmployeeRepository
  payItems: Pick<PayItemRepository, 'listForEmployee'>
  inputs: Pick<PayrollInputRepository, 'listForPeriod'>
}) {
  return {
    async preview(actor: Actor, employeeId: string, period: string): Promise<PayrollResult> {
      const employee = await employees.find(employeeId, actor.organizationId)
      if (!employee) throw notFound('Employee not found')

      if (!isSupportedPeriod(period)) {
        throw invalid('period', `Payroll can be worked out from ${FIRST_SUPPORTED_PERIOD} onwards, not for ${period}`)
      }
      if (!employedDuring(period, employee.hireDate, employee.terminationDate)) {
        const name = `${employee.firstName} ${employee.lastName}`
        throw invalid(
          'period',
          employee.hireDate > periodEnd(period)
            ? `${name} was hired on ${employee.hireDate}, after ${period}`
            : `${name} left on ${employee.terminationDate}, before ${period}`,
        )
      }

      const [items, monthInputs] = await Promise.all([
        payItems.listForEmployee(actor.organizationId, employeeId),
        inputs.listForPeriod(actor.organizationId, period, employeeId),
      ])
      return calculatePayroll({ period, payItems: items, inputs: monthInputs })
    },
  }
}

export type PayrollPreviewService = ReturnType<typeof createPayrollPreviewService>