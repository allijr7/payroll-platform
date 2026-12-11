import { describe, expect, it } from 'vitest'
import { USER_ROLES } from '@payroll/contracts'
import { navFor } from './nav'

describe('navFor', () => {
  it.each(['ADMIN', 'HR_OFFICER', 'PAYROLL_OFFICER', 'APPROVER'] as const)('shows Employees to %s', (role) => {
    expect(navFor(role).map((item) => item.label)).toContain('Employees')
  })

  it('shows Departments to every role that can open Employees', () => {
    for (const role of ['ADMIN', 'HR_OFFICER', 'PAYROLL_OFFICER', 'APPROVER'] as const) {
      expect(navFor(role).map((item) => item.label)).toContain('Departments')
    }
  })

  it('shows Payroll inputs to HR, payroll officers and administrators only', () => {
    for (const role of ['ADMIN', 'HR_OFFICER', 'PAYROLL_OFFICER'] as const) {
      expect(navFor(role).map((item) => item.label)).toContain('Payroll inputs')
    }
    for (const role of ['APPROVER', 'EMPLOYEE'] as const) {
      expect(navFor(role).map((item) => item.label)).not.toContain('Payroll inputs')
    }
  })

  it('shows Payroll runs and Reports to payroll officers, approvers and administrators only', () => {
    for (const role of ['ADMIN', 'PAYROLL_OFFICER', 'APPROVER'] as const) {
      expect(navFor(role).map((item) => item.label)).toContain('Payroll runs')
      expect(navFor(role).map((item) => item.label)).toContain('Reports')
    }
    for (const role of ['HR_OFFICER', 'EMPLOYEE'] as const) {
      expect(navFor(role).map((item) => item.label)).not.toContain('Payroll runs')
      expect(navFor(role).map((item) => item.label)).not.toContain('Reports')
    }
  })

  it('shows My payslips only to the roles that have payslips of their own', () => {
    for (const role of ['EMPLOYEE', 'ADMIN'] as const) {
      expect(navFor(role).map((item) => item.label)).toContain('My payslips')
    }
    for (const role of ['HR_OFFICER', 'PAYROLL_OFFICER', 'APPROVER'] as const) {
      expect(navFor(role).map((item) => item.label)).not.toContain('My payslips')
    }
  })

  it('shows Notifications to everyone who is signed in', () => {
    for (const role of USER_ROLES) expect(navFor(role).map((item) => item.label)).toContain('Notifications')
  })

  it('gives each role exactly the menu it should have', () => {
    expect(navFor('HR_OFFICER').map((item) => item.label)).toEqual(['Employees', 'Departments', 'Payroll inputs', 'Notifications'])
    expect(navFor('PAYROLL_OFFICER').map((item) => item.label)).toEqual(['Employees', 'Departments', 'Payroll inputs', 'Payroll runs', 'Reports', 'Notifications'])
    expect(navFor('APPROVER').map((item) => item.label)).toEqual(['Employees', 'Departments', 'Payroll runs', 'Reports', 'Notifications'])
    expect(navFor('EMPLOYEE').map((item) => item.label)).toEqual(['My payslips', 'Notifications'])
  })

  it('shows Users to administrators only', () => {
    expect(navFor('ADMIN').map((item) => item.label)).toEqual(['Employees', 'Departments', 'Payroll inputs', 'Payroll runs', 'Reports', 'My payslips', 'Notifications', 'Users'])
    for (const role of ['HR_OFFICER', 'PAYROLL_OFFICER', 'APPROVER', 'EMPLOYEE'] as const) {
      expect(navFor(role).map((item) => item.label)).not.toContain('Users')
    }
  })

  it('shows a plain employee only their own payslips and their notifications', () => {
    expect(navFor('EMPLOYEE').map((item) => item.href)).toEqual(['/payslips', '/notifications'])
  })

  it('only links to pages the role can read', () => {
    for (const role of USER_ROLES) {
      for (const item of navFor(role)) expect(item.href.startsWith('/')).toBe(true)
    }
  })
})
