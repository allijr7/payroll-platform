import type { Db } from '@payroll/database'
import type { DepartmentDto } from '@payroll/contracts'
import { conflict } from '../errors/app-error.js'
import { toAuditRow, type AuditEntry } from '../audit/audit.repository.js'

export interface DepartmentRepository {
  list(organizationId: string): Promise<DepartmentDto[]>
  find(id: string, organizationId: string): Promise<DepartmentDto | null>
  // Case-insensitive: "finance" clashes with "Finance"
  nameTaken(organizationId: string, name: string, exceptId?: string): Promise<boolean>
  createWithAudit(
    data: { organizationId: string; name: string },
    buildAudit: (created: DepartmentDto) => AuditEntry[],
  ): Promise<DepartmentDto>
  updateWithAudit(
    id: string,
    organizationId: string,
    changes: { name?: string; isActive?: boolean },
    buildAudit: (updated: DepartmentDto) => AuditEntry[],
  ): Promise<DepartmentDto | null>
}

const select = { id: true, name: true, isActive: true, createdAt: true } as const
const toDto = (row: { id: string; name: string; isActive: boolean; createdAt: Date }): DepartmentDto => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
})
const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002'

export function createDepartmentRepository(db: Db): DepartmentRepository {
  return {
    async list(organizationId) {
      const rows = await db.department.findMany({ where: { organizationId }, orderBy: { name: 'asc' }, select })
      return rows.map(toDto)
    },

    async find(id, organizationId) {
      const row = await db.department.findFirst({ where: { id, organizationId }, select })
      return row ? toDto(row) : null
    },

    async nameTaken(organizationId, name, exceptId) {
      const row = await db.department.findFirst({
        where: { organizationId, name: { equals: name, mode: 'insensitive' }, ...(exceptId && { NOT: { id: exceptId } }) },
        select: { id: true },
      })
      return row !== null
    },

    async createWithAudit(data, buildAudit) {
      try {
        return await db.$transaction(async (tx) => {
          const created = toDto(await tx.department.create({ data, select }))
          await tx.auditLog.createMany({ data: buildAudit(created).map(toAuditRow) })
          return created
        })
      } catch (error) {
        if (isUniqueViolation(error)) throw conflict('A department with this name already exists')
        throw error
      }
    },

    async updateWithAudit(id, organizationId, changes, buildAudit) {
      try {
        return await db.$transaction(async (tx) => {
          const result = await tx.department.updateMany({ where: { id, organizationId }, data: changes })
          if (result.count === 0) return null
          const updated = toDto(await tx.department.findUniqueOrThrow({ where: { id }, select }))
          await tx.auditLog.createMany({ data: buildAudit(updated).map(toAuditRow) })
          return updated
        })
      } catch (error) {
        if (isUniqueViolation(error)) throw conflict('A department with this name already exists')
        throw error
      }
    },
  }
}
