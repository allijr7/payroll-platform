import type { AuthUser, UserSummary } from '@payroll/contracts'
import type { CreateUserInput, UpdateUserInput } from '@payroll/validation'
import { conflict, forbidden, notFound } from '../errors/app-error.js'
import type { AuditEntry } from '../audit/audit.repository.js'
import type { UserRepository } from '../auth/auth.repository.js'
import { hashPassword } from '../auth/password.js'

type Actor = Pick<AuthUser, 'organizationId'> & { userId: string }

export function createUserService({ users }: { users: UserRepository }) {
  const base = (actor: Actor, ip: string | null | undefined) => ({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    entityType: 'User',
    ipAddress: ip ?? null,
  })

  return {
    list: (actor: Actor) => users.listByOrganization(actor.organizationId),

    async create(actor: Actor, input: CreateUserInput, ip?: string | null): Promise<UserSummary> {
      if (await users.findByEmail(input.email)) {
        throw conflict('A user with this email already exists')
      }
      const passwordHash = await hashPassword(input.password)
      return users.createWithAudit(
        { organizationId: actor.organizationId, email: input.email, passwordHash, role: input.role },
        (created): AuditEntry[] => [
          {
            ...base(actor, ip),
            action: 'user.created',
            entityId: created.id,
            metadata: { email: created.email, role: created.role },
          },
        ],
      )
    },

    async update(
      actor: Actor,
      targetId: string,
      changes: UpdateUserInput,
      ip?: string | null,
    ): Promise<UserSummary> {
      // Stops an admin locking themselves (and so possibly everyone) out by mistake
      if (targetId === actor.userId) {
        throw forbidden('You cannot change your own role or active status')
      }
      const before = await users.findSummary(targetId, actor.organizationId)
      if (!before) throw notFound('User not found')

      const roleChanged = changes.role !== undefined && changes.role !== before.role
      const statusChanged = changes.isActive !== undefined && changes.isActive !== before.isActive
      if (!roleChanged && !statusChanged) return before // nothing to do, nothing to log

      const updated = await users.updateWithAudit(
        targetId,
        actor.organizationId,
        {
          ...(roleChanged && { role: changes.role }),
          ...(statusChanged && { isActive: changes.isActive }),
        },
        (after): AuditEntry[] => {
          const entries: AuditEntry[] = []
          if (roleChanged) {
            entries.push({
              ...base(actor, ip),
              action: 'user.role_changed',
              entityId: after.id,
              metadata: { email: after.email, from: before.role, to: after.role },
            })
          }
          if (statusChanged) {
            entries.push({
              ...base(actor, ip),
              action: after.isActive ? 'user.reactivated' : 'user.deactivated',
              entityId: after.id,
              metadata: { email: after.email },
            })
          }
          return entries
        },
      )
      if (!updated) throw notFound('User not found')
      return updated
    },
  }
}

export type UserService = ReturnType<typeof createUserService>
