import { Router, type RequestHandler } from 'express'
import { changePasswordSchema, loginSchema } from '@payroll/validation'
import { validateBody } from '../middleware/validate.js'
import type { AuthService } from './auth.service.js'
import { createAuthController } from './auth.controller.js'

export function createAuthRouter({
  auth,
  authenticate,
}: {
  auth: AuthService
  authenticate: RequestHandler
}) {
  const controller = createAuthController(auth)
  const router = Router()

  router.post('/login', validateBody(loginSchema), controller.login)
  router.get('/me', authenticate, controller.me)
  router.post('/change-password', authenticate, validateBody(changePasswordSchema), controller.changePassword)
  return router
}
