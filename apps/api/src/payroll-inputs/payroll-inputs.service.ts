import {
  KINDS_NEEDING_A_DESCRIPTION,
  PAYROLL_INPUT_KINDS,
  calculateOvertime,
  calculateUnpaidLeave,
  employedDuring,
  locksInputs,
  periodEnd,
  summarizeInputs,
  summarizePay,
  type InputsSummary,
  type PayrollInputDto,
} from '@payroll/contracts'
import type { CreatePayrollInputInput, UpdatePayrollInputInput } from '@payroll/validation'
import { AppError, conflict, notFound } from '../errors/app-error.js'
import type { AuditEntry } from '../audit/audit.repository.js'
import type { EmployeeRepository } from '../employees/employees.repository.js'
import type { PayItemRepository } from '../pay-items/pay-items.repository.js'
import type { PayrollRunRepository } from '../payroll-runs/payroll-runs.repository.js'
import type { PayrollInputChanges, PayrollInputRecord, PayrollInputRepository } from './payroll-inputs.repository.js'

type Actor = { userId: string; organizationId: string }

const invalid = (path: string, message: string) => new AppError(400, 'VALIDATION_ERROR', 'Invalid request', [{ path, message }])
const KIND_ORDER = Object.fromEntries(PAYROLL_INPUT_KINDS.map((kind, index) => [kind, index])) as Record<string, number>

export function createPayrollInputService({
  inputs,
  employees,
  payItems,
  runs,
}: {
  inputs: PayrollInputRepository
  employees: EmployeeRepository
  payItems: Pick<PayItemRepository, 'listForEmployee'> // read-only: to find the basic salary
  runs: Pick<PayrollRunRepository, 'findLive'> // read-only: to find out whether the month is locked
}) {
  // Audit entries say WHICH input and WHAT KIND, never an amount: pay figures stay out of the log
  const base = (actor: Actor, ip?: string | null) => ({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    entityType: 'PayrollInput',
    ipAddress: ip ?? null,
  })
  const about = (record: PayrollInputRecord) => ({ employeeId: record.employeeId, period: record.period, kind: record.kind })

  // The basic salary in force on the LAST day of the month. (If there was a raise mid-month, that is the new one.)
  async function basicSalaryFor(actor: Actor, employeeId: string, period: string): Promise<string | null> {
    const items = await payItems.listForEmployee(actor.organizationId, employeeId)
    return summarizePay(items, periodEnd(period)).basicSalary
  }

  // Once a month's payroll run has been submitted for approval, its inputs are locked: what the approver
  // is shown is what gets paid. (Sending the run back, or cancelling it, opens the month again.)
  async function assertMonthOpen(actor: Actor, period: string) {
    const run = await runs.findLive(actor.organizationId, period)
    if (run && locksInputs(run.status)) {
      throw conflict(`Payroll for ${period} has been submitted for approval, so its inputs are locked. Ask for the payroll run to be sent back or cancelled first.`)
    }
  }

  return {
    // One month's inputs for everyone (or one employee), in a steady order, with exact totals
    async list(actor: Actor, query: { period: string; employeeId?: string }): Promise<{ inputs: PayrollInputDto[]; summary: InputsSummary }> {
      const records = await inputs.listForPeriod(actor.organizationId, query.period, query.employeeId)
      const sorted = [...records].sort(
        (a, b) =>
          (a.employeeNumber < b.employeeNumber ? -1 : a.employeeNumber > b.employeeNumber ? 1 : 0) ||
          (KIND_ORDER[a.kind] ?? 0) - (KIND_ORDER[b.kind] ?? 0) ||
          (a.id < b.id ? -1 : 1),
      )
      return { inputs: sorted, summary: summarizeInputs(sorted) }
    },

    async create(actor: Actor, input: CreatePayrollInputInput, ip?: string | null): Promise<PayrollInputDto> {
      const employee = await employees.find(input.employeeId, actor.organizationId)
      if (!employee) throw notFound('Employee not found')
      await assertMonthOpen(actor, input.period)

      // You cannot pay someone for a month they were not employed in
      if (!employedDuring(input.period, employee.hireDate, employee.terminationDate)) {
        const name = `${employee.firstName} ${employee.lastName}`
        throw invalid(
          'period',
          employee.hireDate > periodEnd(input.period)
            ? `${name} was hired on ${employee.hireDate}, after ${input.period}`
            : `${name} left on ${employee.terminationDate}, before ${input.period}`,
        )
      }

      // Overtime from hours, and unpaid leave from days, are worked out here from the basic salary
      let amount = input.amount
      if (amount === null) {
        const basic = await basicSalaryFor(actor, employee.id, input.period)
        if (!basic) {
          throw invalid(
            'quantity',
            `No basic salary applies in ${input.period}, so this cannot be worked out. Set the basic salary first${input.kind === 'OVERTIME' ? ', or enter an amount instead' : ''}.`,
          )
        }
        amount =
          input.kind === 'OVERTIME'
            ? calculateOvertime(basic, input.quantity as string, input.overtimeRate as NonNullable<typeof input.overtimeRate>)
            : calculateUnpaidLeave(basic, input.quantity as string)
        if (amount === '0.00') throw invalid('quantity', 'That works out to less than one cent')
      }

      const created = await inputs.createWithAudit(
        actor.organizationId,
        { ...input, amount },
        (record): AuditEntry[] => [{ ...base(actor, ip), action: 'payroll_input.created', entityId: record.id, metadata: about(record) }],
      )
      return created
    },

    async update(actor: Actor, id: string, input: UpdatePayrollInputInput, ip?: string | null): Promise<PayrollInputDto> {
      const current = await inputs.find(actor.organizationId, id)
      if (!current) throw notFound('Payroll input not found')
      await assertMonthOpen(actor, current.period)

      const neverTaxable = current.kind === 'DEDUCTION' || current.kind === 'UNPAID_LEAVE'
      if (neverTaxable && input.isTaxable === true) throw invalid('isTaxable', 'This kind of input is never taxable')

      const changes: PayrollInputChanges = {}
      if (input.description !== undefined && (input.description || null) !== current.description) changes.description = input.description || null
      if (input.amount !== undefined && input.amount !== current.amount) changes.amount = input.amount
      if (input.isTaxable !== undefined && input.isTaxable !== current.isTaxable) changes.isTaxable = input.isTaxable

      if (changes.description === null && KINDS_NEEDING_A_DESCRIPTION.includes(current.kind)) {
        throw invalid('description', 'Say what this is for')
      }
      if (Object.keys(changes).length === 0) return current // nothing to do, nothing to log

      const updated = await inputs.updateWithAudit(actor.organizationId, id, changes, (record): AuditEntry[] => [
        { ...base(actor, ip), action: 'payroll_input.updated', entityId: record.id, metadata: { ...about(record), changed: Object.keys(changes) } },
      ])
      if (!updated) throw notFound('Payroll input not found')
      return updated
    },

    // Deleting is for mistakes. (Once a month's payroll run has been submitted, its inputs are locked.)
    async remove(actor: Actor, id: string, ip?: string | null): Promise<void> {
      const current = await inputs.find(actor.organizationId, id)
      if (!current) throw notFound('Payroll input not found')
      await assertMonthOpen(actor, current.period)

      const deleted = await inputs.deleteWithAudit(actor.organizationId, id, (record): AuditEntry[] => [
        { ...base(actor, ip), action: 'payroll_input.deleted', entityId: record.id, metadata: about(record) },
      ])
      if (!deleted) throw notFound('Payroll input not found')
    },
  }
}

export type PayrollInputService = ReturnType<typeof createPayrollInputService>