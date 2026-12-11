import type { Db } from '@payroll/database'
import type { PayItemKind } from '@payroll/contracts'
import { conflict } from '../errors/app-error.js'
import { toAuditRow, type AuditEntry } from '../audit/audit.repository.js'
import { day, toDate } from '../lib/dates.js'
import { violatesConstraint } from '../lib/db-errors.js'

export interface PayItemRecord {
  id: string
  employeeId: string
  kind: PayItemKind
  name: string
  amount: string // exact text with two decimals, e.g. "85000.50"
  isTaxable: boolean
  effectiveFrom: string
  effectiveTo: string | null
}

export interface PayItemData {
  kind: PayItemKind
  name: string
  amount: string
  isTaxable: boolean
  effectiveFrom: string
  effectiveTo: string | null
}

// Every method is scoped to one organization AND one employee
export interface PayItemRepository {
  listForEmployee(organizationId: string, employeeId: string): Promise<PayItemRecord[]>
  find(organizationId: string, employeeId: string, itemId: string): Promise<PayItemRecord | null>
  createWithAudit(
    organizationId: string,
    employeeId: string,
    data: PayItemData,
    buildAudit: (created: PayItemRecord) => AuditEntry[],
  ): Promise<PayItemRecord>
  // The raise: end the current item the day before, and start the new amount, in ONE transaction.
  // Returns null if the item was already changed by someone else a moment earlier.
  reviseWithAudit(
    organizationId: string,
    employeeId: string,
    itemId: string,
    change: { closeOn: string; amount: string; effectiveFrom: string },
    buildAudit: (previous: PayItemRecord, current: PayItemRecord) => AuditEntry[],
  ): Promise<{ previous: PayItemRecord; current: PayItemRecord } | null>
  endWithAudit(
    organizationId: string,
    employeeId: string,
    itemId: string,
    effectiveTo: string | null,
    buildAudit: (updated: PayItemRecord) => AuditEntry[],
  ): Promise<PayItemRecord | null>
}

interface Row {
  id: string
  employeeId: string
  kind: PayItemKind
  name: string
  amount: { toFixed: (digits: number) => string } // a Decimal: exact, unlike a JavaScript number
  isTaxable: boolean
  effectiveFrom: Date
  effectiveTo: Date | null
}

const toRecord = (row: Row): PayItemRecord => ({
  id: row.id,
  employeeId: row.employeeId,
  kind: row.kind,
  name: row.name,
  amount: row.amount.toFixed(2),
  isTaxable: row.isTaxable,
  effectiveFrom: day(row.effectiveFrom)!,
  effectiveTo: day(row.effectiveTo),
})

const OVERLAP_MESSAGE = 'This overlaps another entry with the same name for this employee'
const isOverlap = (error: unknown) => violatesConstraint(error, 'pay_items_no_overlap', '23P01')

export function createPayItemRepository(db: Db): PayItemRepository {
  return {
    async listForEmployee(organizationId, employeeId) {
      const rows = await db.payItem.findMany({ where: { organizationId, employeeId }, orderBy: [{ effectiveFrom: 'desc' }, { id: 'desc' }] })
      return rows.map(toRecord)
    },

    async find(organizationId, employeeId, itemId) {
      const row = await db.payItem.findFirst({ where: { id: itemId, organizationId, employeeId } })
      return row ? toRecord(row) : null
    },

    async createWithAudit(organizationId, employeeId, data, buildAudit) {
      try {
        return await db.$transaction(async (tx) => {
          const created = toRecord(
            await tx.payItem.create({
              data: {
                organizationId,
                employeeId,
                kind: data.kind,
                name: data.name,
                amount: data.amount, // text goes in as text: it is never turned into a floating-point number
                isTaxable: data.isTaxable,
                effectiveFrom: toDate(data.effectiveFrom)!,
                effectiveTo: toDate(data.effectiveTo),
              },
            }),
          )
          await tx.auditLog.createMany({ data: buildAudit(created).map(toAuditRow) })
          return created
        })
      } catch (error) {
        if (isOverlap(error)) throw conflict(OVERLAP_MESSAGE)
        throw error
      }
    },

    async reviseWithAudit(organizationId, employeeId, itemId, change, buildAudit) {
      try {
        return await db.$transaction(async (tx) => {
          // Only an item that is still open-ended can be closed. If two people revise at the same moment,
          // one of them finds it already closed here, changes nothing, and is told to look again.
          const closed = await tx.payItem.updateMany({
            where: { id: itemId, organizationId, employeeId, effectiveTo: null },
            data: { effectiveTo: toDate(change.closeOn) },
          })
          if (closed.count === 0) return null

          const previous = await tx.payItem.findUniqueOrThrow({ where: { id: itemId } })
          const current = await tx.payItem.create({
            data: {
              organizationId,
              employeeId,
              kind: previous.kind,
              name: previous.name,
              amount: change.amount,
              isTaxable: previous.isTaxable,
              effectiveFrom: toDate(change.effectiveFrom)!,
              effectiveTo: null,
            },
          })
          await tx.auditLog.createMany({ data: buildAudit(toRecord(previous), toRecord(current)).map(toAuditRow) })
          return { previous: toRecord(previous), current: toRecord(current) }
        })
      } catch (error) {
        if (isOverlap(error)) throw conflict(OVERLAP_MESSAGE)
        throw error
      }
    },

    async endWithAudit(organizationId, employeeId, itemId, effectiveTo, buildAudit) {
      try {
        return await db.$transaction(async (tx) => {
          const result = await tx.payItem.updateMany({
            where: { id: itemId, organizationId, employeeId },
            data: { effectiveTo: toDate(effectiveTo) },
          })
          if (result.count === 0) return null
          const updated = toRecord(await tx.payItem.findUniqueOrThrow({ where: { id: itemId } }))
          await tx.auditLog.createMany({ data: buildAudit(updated).map(toAuditRow) })
          return updated
        })
      } catch (error) {
        if (isOverlap(error)) throw conflict(OVERLAP_MESSAGE)
        throw error
      }
    },
  }
}