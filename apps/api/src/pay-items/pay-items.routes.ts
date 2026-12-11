import { Router, type Request, type RequestHandler } from 'express'
import { z } from 'zod'
import { createPayItemSchema, endPayItemSchema, payOnSchema, revisePayItemSchema } from '@payroll/validation'
import { AppError, notFound } from '../errors/app-error.js'
import { requirePermission } from '../middleware/require-permission.js'
import { validateBody } from '../middleware/validate.js'
import type { PayItemService } from './pay-items.service.js'

// Mounted at /employees/:employeeId/pay-items. Pay is sensitive: reading needs "compensation:read"
// (HR, payroll, approvers, administrators) and changing it needs "compensation:write" (HR, administrators).
export function createPayItemsRouter({
  payItems,
  authenticate,
}: {
  payItems: PayItemService
  authenticate: RequestHandler
}) {
  const router = Router({ mergeParams: true })
  const actor = (req: Request) => ({ userId: req.auth!.userId, organizationId: req.auth!.organizationId })
  const uuid = (value: unknown, what: string) => {
    const parsed = z.uuid().safeParse(value)
    if (!parsed.success) throw notFound(`${what} not found`)
    return parsed.data
  }

  router.get('/', authenticate, requirePermission('compensation:read'), async (req, res) => {
    const query = payOnSchema.safeParse(req.query)
    if (!query.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Invalid request',
        query.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      )
    }
    res.json(await payItems.list(actor(req), uuid(req.params.employeeId, 'Employee'), query.data.on))
  })

  router.post('/', authenticate, requirePermission('compensation:write'), validateBody(createPayItemSchema), async (req, res) => {
    res.status(201).json({ item: await payItems.create(actor(req), uuid(req.params.employeeId, 'Employee'), req.body, req.ip) })
  })

  router.post('/:itemId/revise', authenticate, requirePermission('compensation:write'), validateBody(revisePayItemSchema), async (req, res) => {
    const employeeId = uuid(req.params.employeeId, 'Employee')
    const itemId = uuid(req.params.itemId, 'Pay item')
    res.json(await payItems.revise(actor(req), employeeId, itemId, req.body, req.ip))
  })

  router.patch('/:itemId', authenticate, requirePermission('compensation:write'), validateBody(endPayItemSchema), async (req, res) => {
    const employeeId = uuid(req.params.employeeId, 'Employee')
    const itemId = uuid(req.params.itemId, 'Pay item')
    res.json({ item: await payItems.end(actor(req), employeeId, itemId, req.body, req.ip) })
  })

  return router
}