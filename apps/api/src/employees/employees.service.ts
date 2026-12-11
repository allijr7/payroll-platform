import type { EmployeeDto, EmployeePage } from '@payroll/contracts'
import type { CreateEmployeeInput, ListEmployeesInput, UpdateEmployeeInput } from '@payroll/validation'
import { AppError, conflict, notFound } from '../errors/app-error.js'
import type { AuditEntry } from '../audit/audit.repository.js'
import type { UserRepository } from '../auth/auth.repository.js'
import type { DepartmentRepository } from '../departments/departments.repository.js'
import type {
  ConflictField,
  EmployeeChanges,
  EmployeeRecord,
  EmployeeRepository,
} from './employees.repository.js'

type Actor = { userId: string; organizationId: string }

const FIELD_LABELS: Record<ConflictField, string> = {
  employeeNumber: 'employee number',
  nationalId: 'ID number',
  kraPin: 'KRA PIN',
}

const invalid = (path: string, message: string) =>
  new AppError(400, 'VALIDATION_ERROR', 'Invalid request', [{ path, message }])

// Roles without the sensitive permission get these fields back as null
export function toEmployeeDto(record: EmployeeRecord, sensitiveVisible: boolean): EmployeeDto {
  const { nationalId, kraPin, nssfNumber, shaNumber, dateOfBirth, ...open } = record
  return {
    ...open,
    sensitiveVisible,
    nationalId: sensitiveVisible ? nationalId : null,
    kraPin: sensitiveVisible ? kraPin : null,
    nssfNumber: sensitiveVisible ? nssfNumber : null,
    shaNumber: sensitiveVisible ? shaNumber : null,
    dateOfBirth: sensitiveVisible ? dateOfBirth : null,
  }
}

// Fields whose change is worth logging (names only: the log never stores ID numbers or PINs)
const LOGGED_FIELDS = [
  'employeeNumber', 'firstName', 'lastName', 'nationalId', 'kraPin', 'nssfNumber', 'shaNumber', 'dateOfBirth',
  'email', 'phone', 'departmentId', 'jobTitle', 'hireDate', 'terminationDate',
] as const

export function createEmployeeService({
  employees,
  departments,
  users,
}: {
  employees: EmployeeRepository
  departments: DepartmentRepository
  users: UserRepository
}) {
  const base = (actor: Actor, ip?: string | null) => ({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    entityType: 'Employee',
    ipAddress: ip ?? null,
  })

  async function requireUsableDepartment(organizationId: string, departmentId: string) {
    const department = await departments.find(departmentId, organizationId)
    if (!department) throw invalid('departmentId', 'Department does not exist in your organization')
    if (!department.isActive) throw invalid('departmentId', 'Department is no longer active')
  }

  async function rejectDuplicates(
    organizationId: string,
    values: Partial<Record<ConflictField, string>>,
    exceptId?: string,
  ) {
    const clashes = await employees.findConflicts(organizationId, values, exceptId)
    if (clashes.length > 0) {
      throw new AppError(
        409,
        'CONFLICT',
        'Another employee already has these details',
        clashes.map((field) => ({ path: field, message: `Another employee already has this ${FIELD_LABELS[field]}` })),
      )
    }
  }

  async function mustFind(actor: Actor, id: string) {
    const record = await employees.find(id, actor.organizationId)
    if (!record) throw notFound('Employee not found')
    return record
  }

  return {
    async list(actor: Actor, filters: ListEmployeesInput, sensitiveVisible: boolean): Promise<EmployeePage> {
      const { records, nextCursor } = await employees.list(actor.organizationId, filters)
      return { employees: records.map((r) => toEmployeeDto(r, sensitiveVisible)), nextCursor }
    },

    async get(actor: Actor, id: string, sensitiveVisible: boolean) {
      return toEmployeeDto(await mustFind(actor, id), sensitiveVisible)
    },

    async create(actor: Actor, input: CreateEmployeeInput, sensitiveVisible: boolean, ip?: string | null) {
      if (input.departmentId) await requireUsableDepartment(actor.organizationId, input.departmentId)
      await rejectDuplicates(actor.organizationId, {
        employeeNumber: input.employeeNumber,
        nationalId: input.nationalId,
        kraPin: input.kraPin,
      })

      const created = await employees.createWithAudit(
        actor.organizationId,
        {
          employeeNumber: input.employeeNumber,
          firstName: input.firstName,
          lastName: input.lastName,
          nationalId: input.nationalId,
          kraPin: input.kraPin,
          nssfNumber: input.nssfNumber ?? null,
          shaNumber: input.shaNumber ?? null,
          dateOfBirth: input.dateOfBirth ?? null,
          email: input.email ?? null,
          phone: input.phone ?? null,
          departmentId: input.departmentId ?? null,
          jobTitle: input.jobTitle,
          hireDate: input.hireDate,
          terminationDate: null,
        },
        (record): AuditEntry[] => [
          { ...base(actor, ip), action: 'employee.created', entityId: record.id, metadata: { employeeNumber: record.employeeNumber } },
        ],
      )
      return toEmployeeDto(created, sensitiveVisible)
    },

    async update(actor: Actor, id: string, input: UpdateEmployeeInput, sensitiveVisible: boolean, ip?: string | null) {
      const before = await mustFind(actor, id)

      // Only fields whose value really changes
      const changes: EmployeeChanges = {}
      for (const [key, value] of Object.entries(input) as [keyof EmployeeChanges, unknown][]) {
        if (value !== undefined && value !== before[key as keyof EmployeeRecord]) {
          ;(changes as Record<string, unknown>)[key] = value
        }
      }
      if (Object.keys(changes).length === 0) return toEmployeeDto(before, sensitiveVisible)

      // Rules that depend on the final state of the record
      const after = { ...before, ...changes }
      if (after.status === 'TERMINATED' && !after.terminationDate) {
        throw invalid('terminationDate', 'A termination date is required when the status is TERMINATED')
      }
      if (after.status !== 'TERMINATED' && after.terminationDate) {
        throw invalid('terminationDate', 'Only terminated employees have a termination date. Clear it with null to reinstate.')
      }
      if (after.terminationDate && after.terminationDate < after.hireDate) {
        throw invalid('terminationDate', 'Termination date cannot be before the hire date')
      }

      if (changes.departmentId) await requireUsableDepartment(actor.organizationId, changes.departmentId)
      await rejectDuplicates(
        actor.organizationId,
        {
          ...(changes.employeeNumber && { employeeNumber: changes.employeeNumber }),
          ...(changes.nationalId && { nationalId: changes.nationalId }),
          ...(changes.kraPin && { kraPin: changes.kraPin }),
        },
        id,
      )

      const changedFields = LOGGED_FIELDS.filter((field) => field in changes)
      const statusChanged = changes.status !== undefined
      const updated = await employees.updateWithAudit(id, actor.organizationId, changes, (record): AuditEntry[] => {
        const entries: AuditEntry[] = []
        if (changedFields.length > 0) {
          entries.push({ ...base(actor, ip), action: 'employee.updated', entityId: record.id, metadata: { changed: changedFields } })
        }
        if (statusChanged) {
          entries.push({
            ...base(actor, ip),
            action: 'employee.status_changed',
            entityId: record.id,
            metadata: { from: before.status, to: record.status },
          })
        }
        return entries
      })
      if (!updated) throw notFound('Employee not found')
      return toEmployeeDto(updated, sensitiveVisible)
    },

    async linkLogin(actor: Actor, id: string, userId: string, sensitiveVisible: boolean, ip?: string | null) {
      const employee = await mustFind(actor, id)
      if (employee.login) throw conflict('This employee already has a login linked')
      const user = await users.findSummary(userId, actor.organizationId)
      if (!user) throw invalid('userId', 'User does not exist in your organization')

      const updated = await employees.setLoginWithAudit(id, actor.organizationId, userId, (record): AuditEntry[] => [
        { ...base(actor, ip), action: 'employee.login_linked', entityId: record.id, metadata: { loginEmail: user.email } },
      ])
      if (!updated) throw notFound('Employee not found')
      return toEmployeeDto(updated, sensitiveVisible)
    },

    async unlinkLogin(actor: Actor, id: string, sensitiveVisible: boolean, ip?: string | null) {
      const employee = await mustFind(actor, id)
      if (!employee.login) return toEmployeeDto(employee, sensitiveVisible)
      const loginEmail = employee.login.email

      const updated = await employees.setLoginWithAudit(id, actor.organizationId, null, (record): AuditEntry[] => [
        { ...base(actor, ip), action: 'employee.login_unlinked', entityId: record.id, metadata: { loginEmail } },
      ])
      if (!updated) throw notFound('Employee not found')
      return toEmployeeDto(updated, sensitiveVisible)
    },
  }
}

export type EmployeeService = ReturnType<typeof createEmployeeService>
