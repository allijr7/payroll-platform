import type { Db } from '@payroll/database'
import { OVERTIME_MULTIPLIERS, OVERTIME_RATES, periodStart, type OvertimeRate, type PayrollInputKind } from '@payroll/contracts'
import { toAuditRow, type AuditEntry } from '../audit/audit.repository.js'
import { day, toDate } from '../lib/dates.js'

export interface PayrollInputRecord {
  id: string
  employeeId: string
  employeeNumber: string
  employeeName: string
  period: string // "2026-10"
  kind: PayrollInputKind
  description: string | null
  amount: string // exact text with two decimals
  isTaxable: boolean
  quantity: string | null // overtime hours or unpaid-leave days
  overtimeRate: OvertimeRate | null
}

export interface PayrollInputData {
  employeeId: string
  period: string
  kind: PayrollInputKind
  description: string | null
  amount: string
  isTaxable: boolean
  quantity: string | null
  overtimeRate: OvertimeRate | null
}

export interface PayrollInputChanges {
  description?: string | null
  amount?: string
  isTaxable?: boolean
}

// Every method is scoped to one organization
export interface PayrollInputRepository {
  listForPeriod(organizationId: string, period: string, employeeId?: string): Promise<PayrollInputRecord[]>
  find(organizationId: string, id: string): Promise<PayrollInputRecord | null>
  createWithAudit(
    organizationId: string,
    data: PayrollInputData,
    buildAudit: (created: PayrollInputRecord) => AuditEntry[],
  ): Promise<PayrollInputRecord>
  updateWithAudit(
    organizationId: string,
    id: string,
    changes: PayrollInputChanges,
    buildAudit: (updated: PayrollInputRecord) => AuditEntry[],
  ): Promise<PayrollInputRecord | null>
  deleteWithAudit(
    organizationId: string,
    id: string,
    buildAudit: (deleted: PayrollInputRecord) => AuditEntry[],
  ): Promise<PayrollInputRecord | null>
}

const withEmployee = { employee: { select: { employeeNumber: true, firstName: true, lastName: true } } } as const

interface Row {
  id: string
  employeeId: string
  period: Date
  kind: PayrollInputKind
  description: string | null
  amount: { toFixed: (digits: number) => string } // Decimals: exact, unlike JavaScript numbers
  isTaxable: boolean
  quantity: { toFixed: (digits: number) => string } | null
  multiplier: { toFixed: (digits: number) => string } | null
  employee: { employeeNumber: string; firstName: string; lastName: string }
}

// 1.5 -> NORMAL, 2.0 -> REST_DAY (whatever the policy file says the multipliers are)
const rateOf = (multiplier: Row['multiplier']): OvertimeRate | null =>
  multiplier ? (OVERTIME_RATES.find((rate) => OVERTIME_MULTIPLIERS[rate] === multiplier.toFixed(1)) ?? null) : null

const toRecord = (row: Row): PayrollInputRecord => ({
  id: row.id,
  employeeId: row.employeeId,
  employeeNumber: row.employee.employeeNumber,
  employeeName: `${row.employee.firstName} ${row.employee.lastName}`,
  period: day(row.period)!.slice(0, 7),
  kind: row.kind,
  description: row.description,
  amount: row.amount.toFixed(2),
  isTaxable: row.isTaxable,
  quantity: row.quantity ? row.quantity.toFixed(2) : null,
  overtimeRate: rateOf(row.multiplier),
})

export function createPayrollInputRepository(db: Db): PayrollInputRepository {
  return {
    async listForPeriod(organizationId, period, employeeId) {
      const rows = await db.payrollInput.findMany({
        where: { organizationId, period: toDate(periodStart(period))!, ...(employeeId && { employeeId }) },
        include: withEmployee,
        orderBy: [{ employee: { employeeNumber: 'asc' } }, { createdAt: 'asc' }, { id: 'asc' }],
      })
      return rows.map(toRecord)
    },

    async find(organizationId, id) {
      const row = await db.payrollInput.findFirst({ where: { id, organizationId }, include: withEmployee })
      return row ? toRecord(row) : null
    },

    async createWithAudit(organizationId, data, buildAudit) {
      return db.$transaction(async (tx) => {
        const created = toRecord(
          await tx.payrollInput.create({
            data: {
              organizationId,
              employeeId: data.employeeId,
              period: toDate(periodStart(data.period))!,
              kind: data.kind,
              description: data.description,
              amount: data.amount, // text goes in as text: never a floating-point number
              isTaxable: data.isTaxable,
              quantity: data.quantity,
              multiplier: data.overtimeRate ? OVERTIME_MULTIPLIERS[data.overtimeRate] : null,
            },
            include: withEmployee,
          }),
        )
        await tx.auditLog.createMany({ data: buildAudit(created).map(toAuditRow) })
        return created
      })
    },

    async updateWithAudit(organizationId, id, changes, buildAudit) {
      return db.$transaction(async (tx) => {
        const result = await tx.payrollInput.updateMany({
          where: { id, organizationId },
          data: {
            ...(changes.description !== undefined && { description: changes.description }),
            ...(changes.amount !== undefined && { amount: changes.amount }),
            ...(changes.isTaxable !== undefined && { isTaxable: changes.isTaxable }),
          },
        })
        if (result.count === 0) return null
        const updated = toRecord(await tx.payrollInput.findUniqueOrThrow({ where: { id }, include: withEmployee }))
        await tx.auditLog.createMany({ data: buildAudit(updated).map(toAuditRow) })
        return updated
      })
    },

    async deleteWithAudit(organizationId, id, buildAudit) {
      return db.$transaction(async (tx) => {
        const row = await tx.payrollInput.findFirst({ where: { id, organizationId }, include: withEmployee })
        if (!row) return null
        await tx.payrollInput.delete({ where: { id } })
        const deleted = toRecord(row)
        await tx.auditLog.createMany({ data: buildAudit(deleted).map(toAuditRow) })
        return deleted
      })
    },
  }
}