import { describe, expect, it } from 'vitest'
import { TABLE_KINDS, isTableKind, p9Year, reportsFor } from './report-view'

describe('reportsFor', () => {
  it('offers payroll officers, HR and administrators every report on a run, in order', () => {
    for (const role of ['PAYROLL_OFFICER', 'HR_OFFICER', 'ADMIN'] as const) {
      expect(reportsFor(role).map((r) => r.kind)).toEqual(['register', 'paye', 'nssf', 'shif', 'housing-levy'])
    }
  })
  it('offers an approver only the register: they may not see the reports that carry KRA PINs', () => {
    expect(reportsFor('APPROVER').map((r) => r.kind)).toEqual(['register'])
  })
  it('offers a plain employee nothing, and gives each report a label and a description', () => {
    expect(reportsFor('EMPLOYEE')).toEqual([])
    expect(reportsFor('PAYROLL_OFFICER')[0]).toMatchObject({ kind: 'register', label: 'Payroll register' })
  })
})

describe('isTableKind', () => {
  it('knows the reports on a run, and not a P9 or anything else', () => {
    for (const kind of TABLE_KINDS) expect(isTableKind(kind)).toBe(true)
    for (const other of ['p9', 'payslips', '', 'REGISTER', '../x']) expect(isTableKind(other)).toBe(false)
  })
})

describe('p9Year', () => {
  const now = new Date('2026-10-15T09:00:00Z')
  it('uses this year when none is asked for', () => {
    expect(p9Year(undefined, now)).toEqual({ year: '2026', valid: true })
  })
  it('uses the year asked for', () => {
    expect(p9Year('2025', now)).toEqual({ year: '2025', valid: true })
  })
  it('falls back to this year, saying it was not valid, for anything silly', () => {
    for (const bad of ['', '26', 'abcd', '1999', '2101', '2026-01']) expect(p9Year(bad, now)).toEqual({ year: '2026', valid: false })
  })
  it('goes by the year it is in Nairobi, which is three hours ahead of UTC', () => {
    expect(p9Year(undefined, new Date('2026-12-31T22:00:00Z')).year).toBe('2027')
  })
})