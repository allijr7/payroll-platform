import type { NotificationKind } from './notifications'

export const EMAIL_STATUSES = ['PENDING', 'SENDING', 'SENT', 'FAILED', 'SKIPPED'] as const
export type EmailStatus = (typeof EMAIL_STATUSES)[number]

// An email that was given up on, for an administrator to look at
export interface FailedEmailDto {
  id: string
  to: string | null // the login address it was meant for
  kind: NotificationKind
  period: string | null
  attempts: number
  lastError: string | null
  updatedAt: string
}

export interface EmailOutboxSummaryDto {
  counts: Record<EmailStatus, number>
  failed: FailedEmailDto[] // the 20 most recent
}