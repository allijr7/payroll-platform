import { describe, expect, it } from 'vitest'
import type { UserSummary } from '@payroll/contracts'
import { availableLoginCandidates, candidateLabel } from './login-candidates'

const user = (email: string, overrides: Partial<UserSummary> = {}): UserSummary => ({
  id: email,
  email,
  role: 'EMPLOYEE',
  isActive: true,
  createdAt: '2026-10-08T00:00:00.000Z',
  employee: null,
  ...overrides,
})

describe('availableLoginCandidates', () => {
  it('offers only active users who are not linked to an employee yet', () => {
    const users = [
      user('free@a.example'),
      user('linked@a.example', { employee: { id: 'e1', employeeNumber: 'EMP-001' } }),
      user('gone@a.example', { isActive: false }),
    ]
    expect(availableLoginCandidates(users).map((u) => u.email)).toEqual(['free@a.example'])
  })

  it('sorts by email so the list does not jump around', () => {
    expect(availableLoginCandidates([user('c@a.example'), user('a@a.example'), user('b@a.example')]).map((u) => u.email)).toEqual([
      'a@a.example', 'b@a.example', 'c@a.example',
    ])
  })

  it('returns nothing when nobody is free', () => {
    expect(availableLoginCandidates([])).toEqual([])
  })
})

describe('candidateLabel', () => {
  it('shows the email and the role', () => {
    expect(candidateLabel({ email: 'p@a.example', role: 'PAYROLL_OFFICER' })).toBe('p@a.example (Payroll Officer)')
  })
})
