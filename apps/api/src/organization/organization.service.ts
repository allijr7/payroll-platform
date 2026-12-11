import type { OrganizationDto } from '@payroll/contracts'
import type { UpdateOrganizationInput } from '@payroll/validation'
import { notFound } from '../errors/app-error.js'
import type { OrganizationRepository } from './organization.repository.js'

type Actor = { userId: string; organizationId: string }

const FIELDS = ['name', 'kraPin', 'nssfEmployerNumber', 'shaEmployerNumber'] as const

export function createOrganizationService({ organizations }: { organizations: OrganizationRepository }) {
  return {
    async get(actor: Actor): Promise<OrganizationDto> {
      const organization = await organizations.get(actor.organizationId)
      if (!organization) throw notFound('Organization not found')
      return organization
    },

    async update(actor: Actor, input: UpdateOrganizationInput, ip?: string | null): Promise<OrganizationDto> {
      const before = await this.get(actor)
      // Only fields whose value really changes count
      const changed = FIELDS.filter((field) => input[field] !== undefined && input[field] !== before[field])
      if (changed.length === 0) return before

      const changes = Object.fromEntries(changed.map((field) => [field, input[field]]))
      return organizations.updateWithAudit(actor.organizationId, changes, (updated) => [
        {
          organizationId: actor.organizationId,
          actorUserId: actor.userId,
          action: 'organization.updated',
          entityType: 'Organization',
          entityId: updated.id,
          // field names only: registration numbers are not secrets, but the log does not need them
          metadata: { changed },
          ipAddress: ip ?? null,
        },
      ])
    },
  }
}

export type OrganizationService = ReturnType<typeof createOrganizationService>
