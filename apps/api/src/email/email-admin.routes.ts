import { Router, type Request, type RequestHandler } from 'express'
import { z } from 'zod'
import { notFound } from '../errors/app-error.js'
import { requirePermission } from '../middleware/require-permission.js'
import type { EmailAdminService } from './email-admin.service.js'

// Mounted at /email-outbox. For administrators: how email delivery is going, and a way to retry what failed.
export function createEmailAdminRouter({ emails, authenticate }: { emails: EmailAdminService; authenticate: RequestHandler }) {
  const router = Router()
  const actor = (req: Request) => ({ userId: req.auth!.userId, organizationId: req.auth!.organizationId })

  router.get('/', authenticate, requirePermission('organization:manage'), async (req, res) => {
    res.json(await emails.summary(actor(req)))
  })

  router.post('/:id/retry', authenticate, requirePermission('organization:manage'), async (req, res) => {
    const id = z.uuid().safeParse(req.params.id)
    if (!id.success) throw notFound('No failed email with that id')
    res.json(await emails.retry(actor(req), id.data, req.ip))
  })

  return router
}