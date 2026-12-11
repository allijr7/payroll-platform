import { Prisma, type Db } from '@payroll/database'
import type { AuditAction, AuditLogEntry, AuditLogPage } from '@payroll/contracts'

export interface AuditEntry {
  organizationId: string
  actorUserId: string | null
  action: AuditAction
  entityType: string
  entityId: string | null
  // Small, non-secret details only. NEVER put passwords, hashes or tokens in here.
  metadata?: Record<string, unknown>
  ipAddress?: string | null
}

export interface AuditRepository {
  record(entry: AuditEntry): Promise<void>
  list(organizationId: string, options: { limit: number; cursor?: string }): Promise<AuditLogPage>
}

// Shared with repositories that write audit rows inside their own database transaction
export const toAuditRow = (entry: AuditEntry) => ({
  organizationId: entry.organizationId,
  actorUserId: entry.actorUserId,
  action: entry.action,
  entityType: entry.entityType,
  entityId: entry.entityId,
  metadata: (entry.metadata ?? undefined) as Prisma.InputJsonObject | undefined,
  ipAddress: entry.ipAddress ?? null,
})

export function createAuditRepository(db: Db): AuditRepository {
  return {
    async record(entry) {
      await db.auditLog.create({ data: toAuditRow(entry) })
    },

    async list(organizationId, { limit, cursor }) {
      // Ids are time-ordered UUIDs (v7), so ordering by id is ordering by time
      const rows = await db.auditLog.findMany({
        where: { organizationId },
        orderBy: { id: 'desc' },
        take: limit + 1,
        ...(cursor && { cursor: { id: cursor }, skip: 1 }),
        include: { actor: { select: { email: true } } },
      })
      const hasMore = rows.length > limit
      const page = hasMore ? rows.slice(0, limit) : rows

      const entries: AuditLogEntry[] = page.map((row) => ({
        id: row.id,
        action: row.action,
        actorUserId: row.actorUserId,
        actorEmail: row.actor?.email ?? null,
        entityType: row.entityType,
        entityId: row.entityId,
        metadata: (row.metadata as Record<string, unknown> | null) ?? null,
        ipAddress: row.ipAddress,
        createdAt: row.createdAt.toISOString(),
      }))
      return { entries, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null }
    },
  }
}
