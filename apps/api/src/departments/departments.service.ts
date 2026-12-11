import type { DepartmentDto } from '@payroll/contracts'
import type { CreateDepartmentInput, UpdateDepartmentInput } from '@payroll/validation'
import { conflict, notFound } from '../errors/app-error.js'
import type { AuditEntry } from '../audit/audit.repository.js'
import type { DepartmentRepository } from './departments.repository.js'

type Actor = { userId: string; organizationId: string }

export function createDepartmentService({ departments }: { departments: DepartmentRepository }) {
  const base = (actor: Actor, ip?: string | null) => ({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    entityType: 'Department',
    ipAddress: ip ?? null,
  })

  return {
    list: (actor: Actor) => departments.list(actor.organizationId),

    async create(actor: Actor, input: CreateDepartmentInput, ip?: string | null): Promise<DepartmentDto> {
      if (await departments.nameTaken(actor.organizationId, input.name)) {
        throw conflict('A department with this name already exists')
      }
      return departments.createWithAudit(
        { organizationId: actor.organizationId, name: input.name },
        (created): AuditEntry[] => [
          { ...base(actor, ip), action: 'department.created', entityId: created.id, metadata: { name: created.name } },
        ],
      )
    },

    async update(actor: Actor, id: string, changes: UpdateDepartmentInput, ip?: string | null): Promise<DepartmentDto> {
      const before = await departments.find(id, actor.organizationId)
      if (!before) throw notFound('Department not found')

      const renamed = changes.name !== undefined && changes.name !== before.name
      const statusChanged = changes.isActive !== undefined && changes.isActive !== before.isActive
      if (!renamed && !statusChanged) return before

      if (renamed && (await departments.nameTaken(actor.organizationId, changes.name!, id))) {
        throw conflict('A department with this name already exists')
      }

      const updated = await departments.updateWithAudit(
        id,
        actor.organizationId,
        { ...(renamed && { name: changes.name }), ...(statusChanged && { isActive: changes.isActive }) },
        (after): AuditEntry[] => {
          const entries: AuditEntry[] = []
          if (renamed) {
            entries.push({ ...base(actor, ip), action: 'department.renamed', entityId: after.id, metadata: { from: before.name, to: after.name } })
          }
          if (statusChanged) {
            entries.push({
              ...base(actor, ip),
              action: after.isActive ? 'department.reactivated' : 'department.deactivated',
              entityId: after.id,
              metadata: { name: after.name },
            })
          }
          return entries
        },
      )
      if (!updated) throw notFound('Department not found')
      return updated
    },
  }
}

export type DepartmentService = ReturnType<typeof createDepartmentService>
