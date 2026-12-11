import type { Db } from '@payroll/database'
import type { ContractType } from '@payroll/contracts'
import { conflict } from '../errors/app-error.js'
import { toAuditRow, type AuditEntry } from '../audit/audit.repository.js'
import { day, toDate } from '../lib/dates.js'

export interface ContractRecord {
  id: string
  employeeId: string
  contractType: ContractType
  startDate: string
  endDate: string | null
  notes: string | null
}

export interface ContractData {
  contractType: ContractType
  startDate: string
  endDate: string | null
  notes: string | null
}

// Every method is scoped to one organization AND one employee
export interface ContractRepository {
  listForEmployee(organizationId: string, employeeId: string): Promise<ContractRecord[]>
  find(organizationId: string, employeeId: string, contractId: string): Promise<ContractRecord | null>
  createWithAudit(
    organizationId: string,
    employeeId: string,
    data: ContractData,
    buildAudit: (created: ContractRecord) => AuditEntry[],
  ): Promise<ContractRecord>
  updateWithAudit(
    organizationId: string,
    employeeId: string,
    contractId: string,
    changes: { endDate?: string | null; notes?: string | null },
    buildAudit: (updated: ContractRecord) => AuditEntry[],
  ): Promise<ContractRecord | null>
}

interface Row {
  id: string
  employeeId: string
  contractType: ContractType
  startDate: Date
  endDate: Date | null
  notes: string | null
}

const toRecord = (row: Row): ContractRecord => ({
  id: row.id,
  employeeId: row.employeeId,
  contractType: row.contractType,
  startDate: day(row.startDate)!,
  endDate: day(row.endDate),
  notes: row.notes,
})

// The database refuses overlapping contracts with its own constraint (see the migration). This
// recognises that refusal, whichever shape the driver wraps it in, so it can become a friendly 409.
const isOverlapViolation = (error: unknown): boolean => {
  const text = [(error as Error)?.message, JSON.stringify(error, Object.getOwnPropertyNames(Object(error)))].join(' ')
  return text.includes('employment_contracts_no_overlap') || text.includes('23P01')
}

const OVERLAP_MESSAGE = 'This contract overlaps another contract for the same employee'

export function createContractRepository(db: Db): ContractRepository {
  return {
    async listForEmployee(organizationId, employeeId) {
      const rows = await db.employmentContract.findMany({
        where: { organizationId, employeeId },
        orderBy: [{ startDate: 'desc' }, { id: 'desc' }],
      })
      return rows.map(toRecord)
    },

    async find(organizationId, employeeId, contractId) {
      const row = await db.employmentContract.findFirst({ where: { id: contractId, organizationId, employeeId } })
      return row ? toRecord(row) : null
    },

    async createWithAudit(organizationId, employeeId, data, buildAudit) {
      try {
        return await db.$transaction(async (tx) => {
          const created = toRecord(
            await tx.employmentContract.create({
              data: {
                organizationId,
                employeeId,
                contractType: data.contractType,
                startDate: toDate(data.startDate)!,
                endDate: toDate(data.endDate),
                notes: data.notes,
              },
            }),
          )
          await tx.auditLog.createMany({ data: buildAudit(created).map(toAuditRow) })
          return created
        })
      } catch (error) {
        if (isOverlapViolation(error)) throw conflict(OVERLAP_MESSAGE)
        throw error
      }
    },

    async updateWithAudit(organizationId, employeeId, contractId, changes, buildAudit) {
      try {
        return await db.$transaction(async (tx) => {
          const result = await tx.employmentContract.updateMany({
            where: { id: contractId, organizationId, employeeId },
            data: {
              ...(changes.endDate !== undefined && { endDate: toDate(changes.endDate) }),
              ...(changes.notes !== undefined && { notes: changes.notes }),
            },
          })
          if (result.count === 0) return null
          const updated = toRecord(await tx.employmentContract.findUniqueOrThrow({ where: { id: contractId } }))
          await tx.auditLog.createMany({ data: buildAudit(updated).map(toAuditRow) })
          return updated
        })
      } catch (error) {
        if (isOverlapViolation(error)) throw conflict(OVERLAP_MESSAGE)
        throw error
      }
    },
  }
}