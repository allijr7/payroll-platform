import { Router, type Request, type RequestHandler } from 'express'
import { z } from 'zod'
import { notFound } from '../errors/app-error.js'
import type { NotificationService } from './notifications.service.js'

// Mounted at /notifications. Anyone signed in has notifications, and only ever sees their own: the person comes from
// their login, never from the address, so there is no way to ask for someone else's.
export function createNotificationsRouter({ notifications, authenticate }: { notifications: NotificationService; authenticate: RequestHandler }) {
  const router = Router()
  const actor = (req: Request) => ({ userId: req.auth!.userId, organizationId: req.auth!.organizationId })

  router.get('/', authenticate, async (req, res) => {
    res.json(await notifications.list(actor(req)))
  })

  router.get('/unread-count', authenticate, async (req, res) => {
    res.json(await notifications.unreadCount(actor(req)))
  })

  router.post('/read-all', authenticate, async (req, res) => {
    res.json(await notifications.markAllRead(actor(req)))
  })

  router.post('/:id/read', authenticate, async (req, res) => {
    const id = z.uuid().safeParse(req.params.id)
    if (!id.success) throw notFound('Notification not found')
    res.json({ notification: await notifications.markRead(actor(req), id.data) })
  })

  return router
}