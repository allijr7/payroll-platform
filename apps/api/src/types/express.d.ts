import type { UserRole } from '@payroll/contracts'

export interface AuthContext {
  userId: string
  organizationId: string
  email: string
  role: UserRole
}

declare global {
  namespace Express {
    interface Request {
      // Set by the authenticate middleware on protected routes
      auth?: AuthContext
    }
  }
}
