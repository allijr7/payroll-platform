// Shapes shared by the API and the web app. Keep this package free of runtime dependencies.
import type { UserRole } from './roles'

export * from './roles'
export * from './permissions'
export * from './audit'
export * from './employees'
export * from './date-ranges'
export * from './employment'
export * from './money'
export * from './pay'
export * from './periods'
export * from './payroll-inputs'
export * from './payroll-calculations'
export * from './employed-during'
export * from './statutory-rates'
export * from './statutory'
export * from './payroll-engine'
export * from './payroll-run'
export * from './csv'
export * from './payslip'
export * from './reports'
export * from './notifications'
export * from './notification-recipients'
export * from './email'

export interface AuthUser {
  id: string
  email: string
  role: UserRole
  organizationId: string
}

export interface LoginResponse {
  accessToken: string
  tokenType: 'Bearer'
  expiresInSeconds: number
  user: AuthUser
}

// A user as shown in the admin's user list (never includes the password hash)
export interface UserSummary {
  id: string
  email: string
  role: UserRole
  isActive: boolean
  createdAt: string
  // The employee record this login belongs to, if any
  employee: { id: string; employeeNumber: string } | null
}

export interface OrganizationDto {
  id: string
  name: string
  kraPin: string | null
  nssfEmployerNumber: string | null
  shaEmployerNumber: string | null
}

export interface DepartmentDto {
  id: string
  name: string
  isActive: boolean
  createdAt: string
}

// Every error from the API has this shape
export interface ApiErrorBody {
  error: {
    code: string
    message: string
    details?: unknown
  }
}
