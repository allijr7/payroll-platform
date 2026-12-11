import type { Db } from '@payroll/database'
import { EMAIL_STATUSES, type EmailOutboxSummaryDto, type FailedEmailDto } from '@payroll/contracts'
import { day } from '../lib/dates.js'

export interface EmailAdminRepository {
  summary(organizationId: string): Promise<EmailOutboxSummaryDto>
  // Puts a failed email back in the queue to be tried afresh. False if there is no such failed email.
  retryFailed(organizationId: string, id: string, now: Date): Promise<boolean>
}

const FAILED_LIMIT = 20

export function createEmailAdminRepository(db: Db): EmailAdminRepository {
  return {
    async summary(organizationId) {
      const [grouped, failedRows] = await Promise.all([
        db.emailOutbox.groupBy({ by: ['status'], where: { organizationId }, _count: { _all: true } }),
        db.emailOutbox.findMany({
          where: { organizationId, status: 'FAILED' },
          orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
          take: FAILED_LIMIT,
          include: { notification: { include: { user: { select: { email: true } }, run: { select: { period: true } } } } },
        }),
      ])
      const counts = Object.fromEntries(EMAIL_STATUSES.map((status) => [status, 0])) as EmailOutboxSummaryDto['counts']
      for (const row of grouped) counts[row.status] = row._count._all
      const failed: FailedEmailDto[] = failedRows.map((row) => ({
        id: row.id,
        to: row.notification.user.email,
        kind: row.notification.kind,
        period: row.notification.run ? day(row.notification.run.period)!.slice(0, 7) : null,
        attempts: row.attempts,
        lastError: row.lastError,
        updatedAt: row.updatedAt.toISOString(),
      }))
      return { counts, failed }
    },

    async retryFailed(organizationId, id, now) {
      // The due time comes from the application's clock, never the database's
      const result = await db.emailOutbox.updateMany({
        where: { id, organizationId, status: 'FAILED' },
        data: { status: 'PENDING', attempts: 0, nextAttemptAt: now, lockedUntil: null },
      })
      return result.count === 1
    },
  }
}