import type { Request, Response } from 'express'
import type { ChangePasswordInput, LoginInput } from '@payroll/validation'
import type { AuthService } from './auth.service.js'

export function createAuthController(auth: AuthService) {
  return {
    async login(req: Request, res: Response) {
      const { email, password } = req.body as LoginInput
      res.json(await auth.login(email, password, req.ip))
    },

    async changePassword(req: Request, res: Response) {
      res.json(await auth.changePassword(req.auth!.userId, req.body as ChangePasswordInput, req.ip))
    },

    me(req: Request, res: Response) {
      const { userId, organizationId, email, role } = req.auth!
      res.json({ user: { id: userId, email, role, organizationId } })
    },
  }
}
