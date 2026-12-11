import { Router, type RequestHandler } from 'express'
import { updateOrganizationSchema } from '@payroll/validation'
import { requirePermission } from '../middleware/require-permission.js'
import { validateBody } from '../middleware/validate.js'
import type { OrganizationService } from './organization.service.js'

export function createOrganizationRouter({
  organization,
  authenticate,
}: {
  organization: OrganizationService
  authenticate: RequestHandler
}) {
  const router = Router()
  // There is one organization per caller: the one on their verified account. No id in the URL.
  const actor = (req: Parameters<RequestHandler>[0]) => ({
    userId: req.auth!.userId,
    organizationId: req.auth!.organizationId,
  })

  router.get('/', authenticate, requirePermission('organization:read'), async (req, res) => {
    res.json({ organization: await organization.get(actor(req)) })
  })

  router.patch(
    '/',
    authenticate,
    requirePermission('organization:manage'),
    validateBody(updateOrganizationSchema),
    async (req, res) => {
      res.json({ organization: await organization.update(actor(req), req.body, req.ip) })
    },
  )

  return router
}
