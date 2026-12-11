import type { Db, Prisma } from '@payroll/database'
import type { EmploymentStatus } from '@payroll/contracts'
import { conflict } from '../errors/app-error.js'
import { toAuditRow, type AuditEntry } from '../audit/audit.repository.js'

// An employee exactly as stored. Dates are YYYY-MM-DD strings.
export interface EmployeeRecord {
  id: string
  employeeNumber: string
  firstName: string
  lastName: string
  nationalId: string
  kraPin: string
  nssfNumber: string | null
  shaNumber: string | null
  dateOfBirth: string | null
  email: string | null
  phone: string | null
  departmentId: string | null
  departmentName: string | null
  jobTitle: string
  hireDate: string
  terminationDate: string | null
  status: EmploymentStatus
  login: { userId: string; email: string } | null
}

export type EmployeeData = Omit<EmployeeRecord, 'id' | 'departmentName' | 'login' | 'status'>
export type EmployeeChanges = Partial<Omit<EmployeeRecord, 'id' | 'departmentName' | 'login'>>
export type ConflictField = 'employeeNumber' | 'nationalId' | 'kraPin'

export interface EmployeeFilters {
  status?: EmploymentStatus
  departmentId?: string
  search?: string
  limit: number
  cursor?: string
}

// Every method is scoped to one organization
export interface EmployeeRepository {
  list(organizationId: string, filters: EmployeeFilters): Promise<{ records: EmployeeRecord[]; nextCursor: string | null }>
  find(id: string, organizationId: string): Promise<EmployeeRecord | null>
  findConflicts(
    organizationId: string,
    values: Partial<Record<ConflictField, string>>,
    exceptId?: string,
  ): Promise<ConflictField[]>
  createWithAudit(
    organizationId: string,
    data: EmployeeData,
    buildAudit: (created: EmployeeRecord) => AuditEntry[],
  ): Promise<EmployeeRecord>
  updateWithAudit(
    id: string,
    organizationId: string,
    changes: EmployeeChanges,
    buildAudit: (updated: EmployeeRecord) => AuditEntry[],
  ): Promise<EmployeeRecord | null>
  setLoginWithAudit(
    id: string,
    organizationId: string,
    userId: string | null,
    buildAudit: (updated: EmployeeRecord) => AuditEntry[],
  ): Promise<EmployeeRecord | null>
}

const include = { department: { select: { name: true } }, user: { select: { id: true, email: true } } } as const
const day = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null)
const toDate = (value: string | null): Date | null => (value ? new Date(`${value}T00:00:00.000Z`) : null)
const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002'

// The columns we read back (listed by hand so the conversion below is easy to follow)
interface Row {
  id: string
  employeeNumber: string
  firstName: string
  lastName: string
  nationalId: string
  kraPin: string
  nssfNumber: string | null
  shaNumber: string | null
  dateOfBirth: Date | null
  email: string | null
  phone: string | null
  departmentId: string | null
  jobTitle: string
  hireDate: Date
  terminationDate: Date | null
  status: EmploymentStatus
  department: { name: string } | null
  user: { id: string; email: string } | null
}

const toRecord = (row: Row): EmployeeRecord => ({
  id: row.id,
  employeeNumber: row.employeeNumber,
  firstName: row.firstName,
  lastName: row.lastName,
  nationalId: row.nationalId,
  kraPin: row.kraPin,
  nssfNumber: row.nssfNumber,
  shaNumber: row.shaNumber,
  dateOfBirth: day(row.dateOfBirth),
  email: row.email,
  phone: row.phone,
  departmentId: row.departmentId,
  departmentName: row.department?.name ?? null,
  jobTitle: row.jobTitle,
  hireDate: day(row.hireDate)!,
  terminationDate: day(row.terminationDate),
  status: row.status,
  login: row.user ? { userId: row.user.id, email: row.user.email } : null,
})

// Dates arrive as YYYY-MM-DD strings but the database wants Date objects
function toUpdateData(changes: EmployeeChanges): Prisma.EmployeeUncheckedUpdateManyInput {
  const { dateOfBirth, hireDate, terminationDate, ...rest } = changes
  return {
    ...rest,
    ...(dateOfBirth !== undefined && { dateOfBirth: toDate(dateOfBirth) }),
    ...(hireDate !== undefined && { hireDate: toDate(hireDate)! }),
    ...(terminationDate !== undefined && { terminationDate: toDate(terminationDate) }),
  }
}

function toCreateData(organizationId: string, data: EmployeeData): Prisma.EmployeeUncheckedCreateInput {
  return {
    ...data,
    organizationId,
    dateOfBirth: toDate(data.dateOfBirth),
    hireDate: toDate(data.hireDate)!,
    terminationDate: toDate(data.terminationDate),
  }
}

export function createEmployeeRepository(db: Db): EmployeeRepository {
  return {
    async list(organizationId, { status, departmentId, search, limit, cursor }) {
      // "wanjiru kam" finds Wanjiru Kamau: every word must match the first name, last name or number
      const terms = search ? search.split(/\s+/).filter(Boolean) : []
      const rows = await db.employee.findMany({
        where: {
          organizationId,
          ...(status && { status }),
          ...(departmentId && { departmentId }),
          ...(terms.length > 0 && {
            AND: terms.map((term) => ({
              OR: [
                { firstName: { contains: term, mode: 'insensitive' as const } },
                { lastName: { contains: term, mode: 'insensitive' as const } },
                { employeeNumber: { contains: term, mode: 'insensitive' as const } },
              ],
            })),
          }),
        },
        orderBy: [{ employeeNumber: 'asc' }, { id: 'asc' }],
        take: limit + 1,
        ...(cursor && { cursor: { id: cursor }, skip: 1 }),
        include,
      })
      const hasMore = rows.length > limit
      const page = hasMore ? rows.slice(0, limit) : rows
      return { records: page.map(toRecord), nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null }
    },

    async find(id, organizationId) {
      const row = await db.employee.findFirst({ where: { id, organizationId }, include })
      return row ? toRecord(row) : null
    },

    async findConflicts(organizationId, values, exceptId) {
      const checks = (Object.entries(values) as [ConflictField, string][]).map(([field, value]) => ({ [field]: value }))
      if (checks.length === 0) return []
      const rows = await db.employee.findMany({
        where: { organizationId, OR: checks, ...(exceptId && { NOT: { id: exceptId } }) },
        select: { employeeNumber: true, nationalId: true, kraPin: true },
      })
      return (Object.keys(values) as ConflictField[]).filter((field) => rows.some((row) => row[field] === values[field]))
    },

    async createWithAudit(organizationId, data, buildAudit) {
      try {
        return await db.$transaction(async (tx) => {
          const created = toRecord(await tx.employee.create({ data: toCreateData(organizationId, data), include }))
          await tx.auditLog.createMany({ data: buildAudit(created).map(toAuditRow) })
          return created
        })
      } catch (error) {
        if (isUniqueViolation(error)) throw conflict('An employee with the same number, ID or KRA PIN already exists')
        throw error
      }
    },

    async updateWithAudit(id, organizationId, changes, buildAudit) {
      try {
        return await db.$transaction(async (tx) => {
          const result = await tx.employee.updateMany({ where: { id, organizationId }, data: toUpdateData(changes) })
          if (result.count === 0) return null
          const updated = toRecord(await tx.employee.findUniqueOrThrow({ where: { id }, include }))
          await tx.auditLog.createMany({ data: buildAudit(updated).map(toAuditRow) })
          return updated
        })
      } catch (error) {
        if (isUniqueViolation(error)) throw conflict('Another employee already has this number, ID or KRA PIN')
        throw error
      }
    },

    async setLoginWithAudit(id, organizationId, userId, buildAudit) {
      try {
        return await db.$transaction(async (tx) => {
          const result = await tx.employee.updateMany({ where: { id, organizationId }, data: { userId } })
          if (result.count === 0) return null
          const updated = toRecord(await tx.employee.findUniqueOrThrow({ where: { id }, include }))
          await tx.auditLog.createMany({ data: buildAudit(updated).map(toAuditRow) })
          return updated
        })
      } catch (error) {
        if (isUniqueViolation(error)) throw conflict('This login is already linked to another employee')
        throw error
      }
    },
  }
}
