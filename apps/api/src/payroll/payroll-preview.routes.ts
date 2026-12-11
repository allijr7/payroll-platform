import { Router, type Request, type RequestHandler } from 'express'
import { z } from 'zod'
import { periodSchema } from '@payroll/validation'
import { AppError, notFound } from '../errors/app-error.js'
import { requirePermission } from '../middleware/require-permission.js'
import type { PayrollPreviewService } from './payroll-preview.service.js'

const querySchema = z.object({ period: periodSchema })

// Mounted at /employees/:employeeId/payroll. A calculation shows someone's whole pay and deductions, so it is
// for the people who prepare and approve payroll (and administrators): the "payroll-run:read" permission.
export function createPayrollPreviewRouter({
  preview,
  authenticate,
}: {
  preview: PayrollPreviewService
  authenticate: RequestHandler
}) {
  const router = Router({ mergeParams: true })
  const actor = (req: Request) => ({ userId: req.auth!.userId, organizationId: req.auth!.organizationId })

  router.get('/', authenticate, requirePermission('payroll-run:read'), async (req, res) => {
    const employeeId = z.uuid().safeParse(req.params.employeeId)
    if (!employeeId.success) throw notFound('Employee not found')

    const query = querySchema.safeParse(req.query)
    if (!query.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Invalid request',
        query.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      )
    }
    res.json({ calculation: await preview.preview(actor(req), employeeId.data, query.data.period) })
  })

  return router
}