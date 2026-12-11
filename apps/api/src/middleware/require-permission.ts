import type { RequestHandler } from 'express'
import { can, type Permission } from '@payroll/contracts'
import { forbidden, unauthorized } from '../errors/app-error.js'

// Use after `authenticate`. Lets the request through only if the user's role grants ALL the listed permissions.
export function requirePermission(...permissions: Permission[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) throw unauthorized() // authenticate was forgotten on this route: fail closed
    const { role } = req.auth
    if (!permissions.every((permission) => can(role, permission))) throw forbidden()
    next()
  }
}
