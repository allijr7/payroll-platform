import { Router, type Request, type RequestHandler } from 'express'
import { z } from 'zod'
import { can } from '@payroll/contracts'
import { createEmployeeSchema, linkLoginSchema, listEmployeesSchema, updateEmployeeSchema } from '@payroll/validation'
import { AppError, notFound } from '../errors/app-error.js'
import { requirePermission } from '../middleware/require-permission.js'
import { validateBody } from '../middleware/validate.js'
import type { EmployeeService } from './employees.service.js'

export function createEmployeesRouter({
  employees,
  authenticate,
}: {
  employees: EmployeeService
  authenticate: RequestHandler
}) {
  const router = Router()
  const actor = (req: Request) => ({ userId: req.auth!.userId, organizationId: req.auth!.organizationId })
  const sensitive = (req: Request) => can(req.auth!.role, 'employee:read-sensitive')
  const idOf = (req: Request) => {
    const id = z.uuid().safeParse(req.params.id)
    if (!id.success) throw notFound('Employee not found')
    return id.data
  }

  router.get('/', authenticate, requirePermission('employee:read'), async (req, res) => {
    const query = listEmployeesSchema.safeParse(req.query)
    if (!query.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Invalid request',
        query.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      )
    }
    res.json(await employees.list(actor(req), query.data, sensitive(req)))
  })

  router.get('/:id', authenticate, requirePermission('employee:read'), async (req, res) => {
    res.json({ employee: await employees.get(actor(req), idOf(req), sensitive(req)) })
  })

  router.post('/', authenticate, requirePermission('employee:write'), validateBody(createEmployeeSchema), async (req, res) => {
    res.status(201).json({ employee: await employees.create(actor(req), req.body, sensitive(req), req.ip) })
  })

  router.patch('/:id', authenticate, requirePermission('employee:write'), validateBody(updateEmployeeSchema), async (req, res) => {
    res.json({ employee: await employees.update(actor(req), idOf(req), req.body, sensitive(req), req.ip) })
  })

  // Linking a login gives a person access to the system, so it also needs the user-management permission
  router.put('/:id/login', authenticate, requirePermission('employee:write', 'user:manage'), validateBody(linkLoginSchema), async (req, res) => {
    res.json({ employee: await employees.linkLogin(actor(req), idOf(req), req.body.userId, sensitive(req), req.ip) })
  })

  router.delete('/:id/login', authenticate, requirePermission('employee:write', 'user:manage'), async (req, res) => {
    res.json({ employee: await employees.unlinkLogin(actor(req), idOf(req), sensitive(req), req.ip) })
  })

  return router
}
