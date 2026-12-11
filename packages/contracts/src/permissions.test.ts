import { describe, expect, it } from 'vitest'
import { PERMISSIONS, ROLE_PERMISSIONS, can } from './permissions'
import { USER_ROLES } from './roles'

describe('permission matrix', () => {
  it('defines every role', () => {
    expect(Object.keys(ROLE_PERMISSIONS).sort()).toEqual([...USER_ROLES].sort())
  })

  it('only grants permissions that exist', () => {
    for (const role of USER_ROLES) {
      for (const permission of ROLE_PERMISSIONS[role]) {
        expect(PERMISSIONS).toContain(permission)
      }
    }
  })

  it('gives ADMIN every permission', () => {
    for (const permission of PERMISSIONS) expect(can('ADMIN', permission)).toBe(true)
  })

  it('lets an EMPLOYEE see only their own payslip', () => {
    expect(ROLE_PERMISSIONS.EMPLOYEE).toEqual(['payslip:read-own'])
  })

  it('lets HR manage departments but not the organization itself', () => {
    expect(can('HR_OFFICER', 'department:manage')).toBe(true)
    expect(can('HR_OFFICER', 'organization:manage')).toBe(false)
    expect(can('EMPLOYEE', 'organization:read')).toBe(false)
  })

  it('shows national ID, KRA PIN and similar details only to the roles that maintain or report them', () => {
    expect(can('HR_OFFICER', 'employee:read-sensitive')).toBe(true)
    expect(can('PAYROLL_OFFICER', 'employee:read-sensitive')).toBe(true)
    expect(can('APPROVER', 'employee:read')).toBe(true)
    expect(can('APPROVER', 'employee:read-sensitive')).toBe(false)
    expect(can('EMPLOYEE', 'employee:read-sensitive')).toBe(false)
  })

  it('keeps user and audit administration to ADMIN', () => {
    for (const role of USER_ROLES.filter((r) => r !== 'ADMIN')) {
      expect(can(role, 'user:manage')).toBe(false)
      expect(can(role, 'user:read')).toBe(false)
      expect(can(role, 'audit:read')).toBe(false)
      expect(can(role, 'organization:manage')).toBe(false)
    }
  })

  it('separates duties: nobody who prepares payroll can also approve or finalize it', () => {
    for (const role of USER_ROLES.filter((r) => r !== 'ADMIN')) {
      const prepares = can(role, 'payroll-run:prepare')
      const approves = can(role, 'payroll-run:approve') || can(role, 'payroll-run:finalize')
      expect(prepares && approves).toBe(false)
    }
  })

  it('does not let the people who set pay also run payroll', () => {
    expect(can('HR_OFFICER', 'payroll-run:prepare')).toBe(false)
    expect(can('PAYROLL_OFFICER', 'compensation:write')).toBe(false)
  })
})
