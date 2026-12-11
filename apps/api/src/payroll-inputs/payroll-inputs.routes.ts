import { Router, type Request, type RequestHandler } from 'express'
import { z } from 'zod'
import { createPayrollInputSchema, listPayrollInputsQuerySchema, updatePayrollInputSchema } from '@payroll/validation'
import { AppError, notFound } from '../errors/app-error.js'
import { requirePermission } from '../middleware/require-permission.js'
import { validateBody } from '../middleware/validate.js'
import type { PayrollInputService } from './payroll-inputs.service.js'

// Mounted at /payroll-inputs. HR, payroll officers and administrators may read and write them.
export function createPayrollInputsRouter({
  payrollInputs,
  authenticate,
}: {
  payrollInputs: PayrollInputService
  authenticate: RequestHandler
}) {
  const router = Router()
  const actor = (req: Request) => ({ userId: req.auth!.userId, organizationId: req.auth!.organizationId })
  const idOf = (req: Request) => {
    const parsed = z.uuid().safeParse(req.params.id)
    if (!parsed.success) throw notFound('Payroll input not found')
    return parsed.data
  }

  router.get('/', authenticate, requirePermission('payroll-input:read'), async (req, res) => {
    const query = listPayrollInputsQuerySchema.safeParse(req.query)
    if (!query.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Invalid request',
        query.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      )
    }
    res.json(await payrollInputs.list(actor(req), query.data))
  })

  router.post('/', authenticate, requirePermission('payroll-input:write'), validateBody(createPayrollInputSchema), async (req, res) => {
    res.status(201).json({ input: await payrollInputs.create(actor(req), req.body, req.ip) })
  })

  router.patch('/:id', authenticate, requirePermission('payroll-input:write'), validateBody(updatePayrollInputSchema), async (req, res) => {
    res.json({ input: await payrollInputs.update(actor(req), idOf(req), req.body, req.ip) })
  })

  router.delete('/:id', authenticate, requirePermission('payroll-input:write'), async (req, res) => {
    await payrollInputs.remove(actor(req), idOf(req), req.ip)
    res.status(204).end()
  })

  return router
}