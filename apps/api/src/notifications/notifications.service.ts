import type { NotificationDto, NotificationListDto } from '@payroll/contracts'
import { notFound } from '../errors/app-error.js'
import { describeNotification } from './describe.js'
import type { NotificationRepository, NotificationRow } from './notifications.repository.js'

type Actor = { userId: string; organizationId: string }

const LIST_LIMIT = 50

export function createNotificationService({ notifications }: { notifications: NotificationRepository }) {
  const toDto = (row: NotificationRow): NotificationDto => ({
    id: row.id,
    kind: row.kind,
    ...describeNotification(row),
    readAt: row.readAt,
    createdAt: row.createdAt,
  })

  return {
    // The newest 50, and how many are unread in all
    async list(actor: Actor): Promise<NotificationListDto> {
      const [rows, unreadCount] = await Promise.all([
        notifications.listForUser(actor.organizationId, actor.userId, LIST_LIMIT),
        notifications.countUnread(actor.organizationId, actor.userId),
      ])
      return { notifications: rows.map(toDto), unreadCount }
    },

    async unreadCount(actor: Actor): Promise<{ unreadCount: number }> {
      return { unreadCount: await notifications.countUnread(actor.organizationId, actor.userId) }
    },

    // Someone else's notification is "not found", the same as one that does not exist
    async markRead(actor: Actor, id: string): Promise<NotificationDto> {
      const row = await notifications.markRead(actor.organizationId, actor.userId, id)
      if (!row) throw notFound('Notification not found')
      return toDto(row)
    },

    async markAllRead(actor: Actor): Promise<{ marked: number }> {
      return { marked: await notifications.markAllRead(actor.organizationId, actor.userId) }
    },
  }
}

export type NotificationService = ReturnType<typeof createNotificationService>