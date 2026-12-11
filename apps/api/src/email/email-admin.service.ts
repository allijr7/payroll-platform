import type { EmailOutboxSummaryDto } from '@payroll/contracts'
import type { AuditRepository } from '../audit/audit.repository.js'
import { notFound } from '../errors/app-error.js'
import type { EmailAdminRepository } from './email-admin.repository.js'

type Actor = { userId: string; organizationId: string }

export function createEmailAdminService({ emails, audit, now = () => new Date() }: { emails: EmailAdminRepository; audit: AuditRepository; now?: () => Date }) {
  return {
    summary(actor: Actor): Promise<EmailOutboxSummaryDto> {
      return emails.summary(actor.organizationId)
    },

    // A failed email that was not sent can be tried again, for instance once a wrong setting has been fixed.
    // One that WAS sent can never be sent again this way: only failed ones are put back.
    async retry(actor: Actor, id: string, ip?: string | null): Promise<{ retried: true }> {
      const done = await emails.retryFailed(actor.organizationId, id, now())
      if (!done) throw notFound('No failed email with that id')
      await audit.record({ organizationId: actor.organizationId, actorUserId: actor.userId, action: 'email.retried', entityType: 'EmailOutbox', entityId: id, metadata: {}, ipAddress: ip ?? null })
      return { retried: true }
    },
  }
}

export type EmailAdminService = ReturnType<typeof createEmailAdminService>