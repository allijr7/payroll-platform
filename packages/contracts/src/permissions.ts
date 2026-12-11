import type { UserRole } from './roles'

// What a user can DO. Routes ask for a permission, never for a role, so changing
// who may do what only means editing the matrix below. New phases add rows here.
export const PERMISSIONS = [
  'organization:read',
  'organization:manage',
  'department:manage',
  'user:read',
  'user:manage',
  'audit:read',
  'employee:read',
  'employee:write',
  'employee:read-sensitive', // national ID, KRA PIN, NSSF/SHA numbers, date of birth
  'compensation:read',
  'compensation:write',
  'payroll-input:read',
  'payroll-input:write',
  'payroll-run:read',
  'payroll-run:prepare', // create, calculate and submit a run for approval
  'payroll-run:approve',
  'payroll-run:finalize',
  'report:read',
  'payslip:read-own',
  'payslip:read-any',
] as const

export type Permission = (typeof PERMISSIONS)[number]

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  ADMIN: PERMISSIONS,

  HR_OFFICER: [
    'organization:read',
    'department:manage',
    'employee:read',
    'employee:read-sensitive',
    'employee:write',
    'compensation:read',
    'compensation:write',
    'payroll-input:read',
    'payroll-input:write',
    'report:read',
  ],

  PAYROLL_OFFICER: [
    'organization:read',
    'employee:read',
    'employee:read-sensitive',
    'compensation:read',
    'payroll-input:read',
    'payroll-input:write',
    'payroll-run:read',
    'payroll-run:prepare',
    'report:read',
    'payslip:read-any',
  ],

  // Separation of duties: the people who prepare payroll cannot approve it
  APPROVER: [
    'organization:read',
    'employee:read',
    'compensation:read',
    'payroll-run:read',
    'payroll-run:approve',
    'payroll-run:finalize',
    'report:read',
  ],

  EMPLOYEE: ['payslip:read-own'],
}

export function can(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission)
}
