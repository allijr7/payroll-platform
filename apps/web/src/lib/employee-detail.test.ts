import { describe, expect, it } from 'vitest'
import type { EmployeeDto } from '@payroll/contracts'
import { buildSections, RESTRICTED } from './employee-detail'

const employee: EmployeeDto = {
  id: '0199a000-0000-7000-8000-000000000001',
  employeeNumber: 'EMP-001',
  firstName: 'Wanjiru',
  lastName: 'Kamau',
  jobTitle: 'Driver',
  status: 'ACTIVE',
  hireDate: '2026-01-15',
  terminationDate: null,
  email: null,
  phone: '+254712345678',
  departmentId: null,
  departmentName: null,
  login: null,
  sensitiveVisible: true,
  nationalId: '31415926',
  kraPin: 'A012345678Z',
  nssfNumber: null,
  shaNumber: null,
  dateOfBirth: '1990-05-20',
}

const rows = (e: EmployeeDto) => Object.fromEntries(buildSections(e).flatMap((s) => s.rows).map((r) => [r.label, r]))

describe('buildSections', () => {
  it('shows everything to a role with access', () => {
    const r = rows(employee)
    expect(r['ID number']).toEqual({ label: 'ID number', value: '31415926' })
    expect(r['KRA PIN']?.value).toBe('A012345678Z')
    expect(r['Date of birth']?.value).toBe('20 May 1990')
    expect(r['Full name']?.value).toBe('Wanjiru Kamau')
    expect(r['Hire date']?.value).toBe('15 Jan 2026')
    expect(r['Status']?.value).toBe('Active')
  })

  it('greys out anything that is simply not set', () => {
    const r = rows(employee)
    expect(r['NSSF number']).toEqual({ label: 'NSSF number', value: '—', muted: true })
    expect(r['Email']).toEqual({ label: 'Email', value: '—', muted: true })
    expect(r['Department']?.muted).toBe(true)
  })

  it('shows "Restricted" for sensitive fields when the role has no access, even for ones that are set', () => {
    const r = rows({ ...employee, sensitiveVisible: false, nationalId: null, kraPin: null, dateOfBirth: null })
    for (const label of ['ID number', 'Date of birth', 'KRA PIN', 'NSSF number', 'SHA number']) {
      expect(r[label]).toEqual({ label, value: RESTRICTED, muted: true })
    }
    // ...while ordinary fields are unaffected
    expect(r['Job title']?.value).toBe('Driver')
    expect(r['Phone']?.value).toBe('+254712345678')
  })

  it('does not put hidden values anywhere in the output', () => {
    const json = JSON.stringify(buildSections({ ...employee, sensitiveVisible: false, nationalId: null, kraPin: null, dateOfBirth: null }))
    expect(json).not.toContain('31415926')
    expect(json).not.toContain('A012345678Z')
  })

  it('only shows a termination date when there is one', () => {
    expect(rows(employee)['Termination date']).toBeUndefined()
    expect(rows({ ...employee, status: 'TERMINATED', terminationDate: '2026-09-30' })['Termination date']?.value).toBe('30 Sep 2026')
  })

  it('shows the linked login, or says there is none', () => {
    expect(rows(employee)['Signs in as']?.value).toBe('No login linked')
    expect(rows({ ...employee, login: { userId: 'u', email: 'w@acme.co.ke' } })['Signs in as']?.value).toBe('w@acme.co.ke')
  })
})
