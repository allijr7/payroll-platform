import type { Db } from '@payroll/database'
import type { UserRole, UserSummary } from '@payroll/contracts'
import { conflict } from '../errors/app-error.js'
import { toAuditRow, type AuditEntry } from '../audit/audit.repository.js'

export interface UserRecord {
  passwordChangedAt: Date | null
  id: string
  organizationId: string
  email: string
  passwordHash: string
  role: UserRole
  isActive: boolean
}

// The only place the auth module talks to the database
export interface UserRepository {
  findByEmail(email: string): Promise<UserRecord | null>
  findById(id: string): Promise<UserRecord | null>
  // Everything below is scoped to one organization
  listByOrganization(organizationId: string): Promise<UserSummary[]>
  findSummary(id: string, organizationId: string): Promise<UserSummary | null>
  // The user and its audit rows are written in ONE database transaction: both happen or neither does
  createWithAudit(
    data: { organizationId: string; email: string; passwordHash: string; role: UserRole },
    buildAudit: (created: UserSummary) => AuditEntry[],
  ): Promise<UserSummary>
  updateWithAudit(
    id: string,
    organizationId: string,
    changes: { role?: UserRole; isActive?: boolean },
    buildAudit: (updated: UserSummary) => AuditEntry[],
  ): Promise<UserSummary | null>
  // New password and its audit row, in one transaction. Also records WHEN, to end older logins.
  changePasswordWithAudit(userId: string, passwordHash: string, buildAudit: () => AuditEntry[]): Promise<void>
}

const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002'

export function createUserRepository(db: Db): UserRepository {
  const select = {
    id: true,
    organizationId: true,
    email: true,
    passwordHash: true,
    role: true,
    isActive: true,
    passwordChangedAt: true,
  } as const

  const summarySelect = {
    id: true,
    email: true,
    role: true,
    isActive: true,
    createdAt: true,
    employee: { select: { id: true, employeeNumber: true } },
  } as const
  const toSummary = (row: {
    id: string
    email: string
    role: UserRole
    isActive: boolean
    createdAt: Date
    employee: { id: string; employeeNumber: string } | null
  }): UserSummary => ({ ...row, createdAt: row.createdAt.toISOString() })

  return {
    findByEmail: (email) => db.user.findUnique({ where: { email }, select }),
    findById: (id) => db.user.findUnique({ where: { id }, select }),

    async listByOrganization(organizationId) {
      const rows = await db.user.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'asc' },
        select: summarySelect,
      })
      return rows.map(toSummary)
    },

    async findSummary(id, organizationId) {
      const row = await db.user.findFirst({ where: { id, organizationId }, select: summarySelect })
      return row ? toSummary(row) : null
    },

    async createWithAudit(data, buildAudit) {
      try {
        return await db.$transaction(async (tx) => {
          const created = toSummary(await tx.user.create({ data, select: summarySelect }))
          await tx.auditLog.createMany({ data: buildAudit(created).map(toAuditRow) })
          return created
        })
      } catch (error) {
        if (isUniqueViolation(error)) throw conflict('A user with this email already exists')
        throw error
      }
    },

    async updateWithAudit(id, organizationId, changes, buildAudit) {
      return db.$transaction(async (tx) => {
        // Scoping by organizationId here means one organization can never touch another's users
        const result = await tx.user.updateMany({ where: { id, organizationId }, data: changes })
        if (result.count === 0) return null
        const updated = toSummary(await tx.user.findUniqueOrThrow({ where: { id }, select: summarySelect }))
        await tx.auditLog.createMany({ data: buildAudit(updated).map(toAuditRow) })
        return updated
      })
    },

    async changePasswordWithAudit(userId, passwordHash, buildAudit) {
      await db.$transaction(async (tx) => {
        await tx.user.update({ where: { id: userId }, data: { passwordHash, passwordChangedAt: new Date() } })
        await tx.auditLog.createMany({ data: buildAudit().map(toAuditRow) })
      })
    },
  }
}
