import { Router, type RequestHandler } from 'express'
import { z } from 'zod'
import { createDepartmentSchema, updateDepartmentSchema } from '@payroll/validation'
import { notFound } from '../errors/app-error.js'
import { requirePermission } from '../middleware/require-permission.js'
import { validateBody } from '../middleware/validate.js'
import type { DepartmentService } from './departments.service.js'

export function createDepartmentsRouter({
  departments,
  authenticate,
}: {
  departments: DepartmentService
  authenticate: RequestHandler
}) {
  const router = Router()
  const actor = (req: Parameters<RequestHandler>[0]) => ({
    userId: req.auth!.userId,
    organizationId: req.auth!.organizationId,
  })

  router.get('/', authenticate, requirePermission('employee:read'), async (req, res) => {
    res.json({ departments: await departments.list(actor(req)) })
  })

  router.post('/', authenticate, requirePermission('department:manage'), validateBody(createDepartmentSchema), async (req, res) => {
    res.status(201).json({ department: await departments.create(actor(req), req.body, req.ip) })
  })

  router.patch('/:id', authenticate, requirePermission('department:manage'), validateBody(updateDepartmentSchema), async (req, res) => {
    const id = z.uuid().safeParse(req.params.id)
    if (!id.success) throw notFound('Department not found')
    res.json({ department: await departments.update(actor(req), id.data, req.body, req.ip) })
  })

  return router
}
