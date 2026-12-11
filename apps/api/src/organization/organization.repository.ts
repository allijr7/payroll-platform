import type { Db } from '@payroll/database'
import type { OrganizationDto } from '@payroll/contracts'
import { toAuditRow, type AuditEntry } from '../audit/audit.repository.js'

export interface OrganizationChanges {
  name?: string
  kraPin?: string | null
  nssfEmployerNumber?: string | null
  shaEmployerNumber?: string | null
}

export interface OrganizationRepository {
  get(organizationId: string): Promise<OrganizationDto | null>
  updateWithAudit(
    organizationId: string,
    changes: OrganizationChanges,
    buildAudit: (updated: OrganizationDto) => AuditEntry[],
  ): Promise<OrganizationDto>
}

const select = { id: true, name: true, kraPin: true, nssfEmployerNumber: true, shaEmployerNumber: true } as const

export function createOrganizationRepository(db: Db): OrganizationRepository {
  return {
    get: (organizationId) => db.organization.findUnique({ where: { id: organizationId }, select }),

    updateWithAudit: (organizationId, changes, buildAudit) =>
      db.$transaction(async (tx) => {
        const updated = await tx.organization.update({ where: { id: organizationId }, data: changes, select })
        await tx.auditLog.createMany({ data: buildAudit(updated).map(toAuditRow) })
        return updated
      }),
  }
}
