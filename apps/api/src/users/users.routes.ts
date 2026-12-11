import { Router, type RequestHandler } from 'express'
import { z } from 'zod'
import { createUserSchema, updateUserSchema } from '@payroll/validation'
import { notFound } from '../errors/app-error.js'
import { requirePermission } from '../middleware/require-permission.js'
import { validateBody } from '../middleware/validate.js'
import type { UserService } from './users.service.js'

export function createUsersRouter({
  userService,
  authenticate,
}: {
  userService: UserService
  authenticate: RequestHandler
}) {
  const router = Router()
  // The actor always comes from the verified token's user, never from the request body
  const actor = (req: Parameters<RequestHandler>[0]) => ({
    userId: req.auth!.userId,
    organizationId: req.auth!.organizationId,
  })

  router.get('/', authenticate, requirePermission('user:read'), async (req, res) => {
    res.json({ users: await userService.list(actor(req)) })
  })

  router.post(
    '/',
    authenticate,
    requirePermission('user:manage'),
    validateBody(createUserSchema),
    async (req, res) => {
      res.status(201).json({ user: await userService.create(actor(req), req.body, req.ip) })
    },
  )

  router.patch(
    '/:id',
    authenticate,
    requirePermission('user:manage'),
    validateBody(updateUserSchema),
    async (req, res) => {
      const id = z.uuid().safeParse(req.params.id)
      if (!id.success) throw notFound('User not found')
      res.json({ user: await userService.update(actor(req), id.data, req.body, req.ip) })
    },
  )

  return router
}
