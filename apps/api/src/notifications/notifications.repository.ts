import type { Db } from '@payroll/database'
import type { NotificationKind } from '@payroll/contracts'
import { day } from '../lib/dates.js'

// What the repository hands back: the facts, not the words (the service turns these into text and a link)
export interface NotificationRow {
  id: string
  kind: NotificationKind
  period: string | null // the month of the run it is about, "2026-10"
  runId: string | null
  employeeId: string | null
  readAt: string | null
  createdAt: string
}

// Everything here is about ONE person's own notifications: every method takes the organization and the user, and
// there is no way to ask for anyone else's.
export interface NotificationRepository {
  listForUser(organizationId: string, userId: string, limit: number): Promise<NotificationRow[]>
  countUnread(organizationId: string, userId: string): Promise<number>
  findForUser(organizationId: string, userId: string, id: string): Promise<NotificationRow | null>
  // Marks one read, once. Marking one that is already read changes nothing and returns it as it is.
  markRead(organizationId: string, userId: string, id: string): Promise<NotificationRow | null>
  markAllRead(organizationId: string, userId: string): Promise<number>
}

const include = { run: { select: { period: true } } } as const
type Row = { id: string; kind: NotificationKind; runId: string | null; employeeId: string | null; readAt: Date | null; createdAt: Date; run: { period: Date } | null }
const toRow = (row: Row): NotificationRow => ({
  id: row.id,
  kind: row.kind,
  period: row.run ? day(row.run.period)!.slice(0, 7) : null,
  runId: row.runId,
  employeeId: row.employeeId,
  readAt: row.readAt ? row.readAt.toISOString() : null,
  createdAt: row.createdAt.toISOString(),
})

export function createNotificationRepository(db: Db): NotificationRepository {
  return {
    async listForUser(organizationId, userId, limit) {
      const rows = await db.notification.findMany({ where: { organizationId, userId }, include, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit })
      return rows.map(toRow)
    },

    countUnread(organizationId, userId) {
      return db.notification.count({ where: { organizationId, userId, readAt: null } })
    },

    async findForUser(organizationId, userId, id) {
      const row = await db.notification.findFirst({ where: { id, organizationId, userId }, include })
      return row ? toRow(row) : null
    },

    async markRead(organizationId, userId, id) {
      // Only an unread one is changed (and only the read time: the database refuses anything else)
      await db.notification.updateMany({ where: { id, organizationId, userId, readAt: null }, data: { readAt: new Date() } })
      const row = await db.notification.findFirst({ where: { id, organizationId, userId }, include })
      return row ? toRow(row) : null
    },

    async markAllRead(organizationId, userId) {
      const result = await db.notification.updateMany({ where: { organizationId, userId, readAt: null }, data: { readAt: new Date() } })
      return result.count
    },
  }
}