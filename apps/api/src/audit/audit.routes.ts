import { Router, type RequestHandler } from 'express'
import { listAuditLogsSchema } from '@payroll/validation'
import { AppError } from '../errors/app-error.js'
import { requirePermission } from '../middleware/require-permission.js'
import type { AuditRepository } from './audit.repository.js'

export function createAuditRouter({
  audit,
  authenticate,
}: {
  audit: AuditRepository
  authenticate: RequestHandler
}) {
  const router = Router()

  router.get('/', authenticate, requirePermission('audit:read'), async (req, res) => {
    const query = listAuditLogsSchema.safeParse(req.query)
    if (!query.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Invalid request',
        query.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      )
    }
    res.json(await audit.list(req.auth!.organizationId, query.data))
  })

  return router
}
