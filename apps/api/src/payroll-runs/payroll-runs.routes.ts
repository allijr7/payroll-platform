import { Router, type Request, type RequestHandler } from 'express'
import { z } from 'zod'
import { createPayrollRunSchema, listPayrollRunsQuerySchema, runReasonSchema } from '@payroll/validation'
import { AppError, notFound } from '../errors/app-error.js'
import { requirePermission } from '../middleware/require-permission.js'
import { validateBody } from '../middleware/validate.js'
import type { PayrollRunService } from './payroll-runs.service.js'

// Mounted at /payroll-runs. Who may do what follows the separation of duties in the permission matrix:
//   payroll-run:read      payroll officers, approvers, administrators: see runs and their calculations
//   payroll-run:prepare   payroll officers, administrators: start, calculate, submit and cancel
//   payroll-run:approve   approvers, administrators: approve, or send back
//   payroll-run:finalize  approvers, administrators: lock the run for good
// On top of that, nobody who prepared or submitted a run may approve, send back or finalize it.
export function createPayrollRunsRouter({ payrollRuns, authenticate }: { payrollRuns: PayrollRunService; authenticate: RequestHandler }) {
  const router = Router()
  const actor = (req: Request) => ({ userId: req.auth!.userId, organizationId: req.auth!.organizationId })
  const uuid = (value: unknown, what: string) => {
    const parsed = z.uuid().safeParse(value)
    if (!parsed.success) throw notFound(`${what} not found`)
    return parsed.data
  }
  const idOf = (req: Request) => uuid(req.params.id, 'Payroll run')

  router.get('/', authenticate, requirePermission('payroll-run:read'), async (req, res) => {
    const query = listPayrollRunsQuerySchema.safeParse(req.query)
    if (!query.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request', query.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })))
    }
    res.json({ runs: await payrollRuns.list(actor(req), query.data) })
  })

  router.post('/', authenticate, requirePermission('payroll-run:prepare'), validateBody(createPayrollRunSchema), async (req, res) => {
    res.status(201).json({ run: await payrollRuns.create(actor(req), req.body, req.ip) })
  })

  router.get('/:id', authenticate, requirePermission('payroll-run:read'), async (req, res) => {
    res.json(await payrollRuns.get(actor(req), idOf(req)))
  })

  router.get('/:id/lines/:employeeId', authenticate, requirePermission('payroll-run:read'), async (req, res) => {
    res.json({ line: await payrollRuns.getLine(actor(req), idOf(req), uuid(req.params.employeeId, 'Employee')) })
  })

  router.post('/:id/calculate', authenticate, requirePermission('payroll-run:prepare'), async (req, res) => {
    res.json({ run: await payrollRuns.calculate(actor(req), idOf(req), req.ip) })
  })

  router.post('/:id/submit', authenticate, requirePermission('payroll-run:prepare'), async (req, res) => {
    res.json({ run: await payrollRuns.submit(actor(req), idOf(req), req.ip) })
  })

  router.post('/:id/approve', authenticate, requirePermission('payroll-run:approve'), async (req, res) => {
    res.json({ run: await payrollRuns.approve(actor(req), idOf(req), req.ip) })
  })

  router.post('/:id/reject', authenticate, requirePermission('payroll-run:approve'), validateBody(runReasonSchema), async (req, res) => {
    res.json({ run: await payrollRuns.reject(actor(req), idOf(req), req.body.reason, req.ip) })
  })

  router.post('/:id/finalize', authenticate, requirePermission('payroll-run:finalize'), async (req, res) => {
    res.json({ run: await payrollRuns.finalize(actor(req), idOf(req), req.ip) })
  })

  router.post('/:id/cancel', authenticate, requirePermission('payroll-run:prepare'), validateBody(runReasonSchema), async (req, res) => {
    res.json({ run: await payrollRuns.cancel(actor(req), idOf(req), req.body.reason, req.ip) })
  })

  return router
}