import { describe, expect, it } from 'vitest'
import { createContractSchema, updateContractSchema } from './contracts'

const issues = (input: unknown) => {
  const result = createContractSchema.safeParse(input)
  return result.success ? [] : result.error.issues.map((i) => [i.path[0], i.message])
}

describe('createContractSchema', () => {
  it('accepts each kind of contract in its normal shape', () => {
    expect(createContractSchema.safeParse({ contractType: 'PERMANENT', startDate: '2026-01-15' }).success).toBe(true)
    expect(createContractSchema.safeParse({ contractType: 'FIXED_TERM', startDate: '2026-01-15', endDate: '2026-12-31' }).success).toBe(true)
    expect(createContractSchema.safeParse({ contractType: 'INTERN', startDate: '2026-01-15', endDate: '2026-04-15' }).success).toBe(true)
    expect(createContractSchema.safeParse({ contractType: 'CASUAL', startDate: '2026-01-15' }).success).toBe(true)
    expect(createContractSchema.safeParse({ contractType: 'CASUAL', startDate: '2026-01-15', endDate: '2026-01-15' }).success).toBe(true)
  })

  it('keeps the end-date rule for each type', () => {
    expect(issues({ contractType: 'PERMANENT', startDate: '2026-01-15', endDate: '2026-12-31' })).toEqual([['endDate', 'A permanent contract has no end date']])
    expect(issues({ contractType: 'FIXED_TERM', startDate: '2026-01-15' })).toEqual([['endDate', 'A fixed-term contract needs an end date']])
    expect(issues({ contractType: 'INTERN', startDate: '2026-01-15' })).toEqual([['endDate', 'An internship needs an end date']])
  })

  it('refuses an end date before the start date', () => {
    expect(issues({ contractType: 'FIXED_TERM', startDate: '2026-06-01', endDate: '2026-05-31' })).toEqual([['endDate', 'The end date cannot be before the start date']])
  })

  it('says what is missing or wrong in plain words', () => {
    expect(issues({})).toEqual([['contractType', 'Choose a contract type'], ['startDate', 'Start date is required']])
    expect(issues({ contractType: 'PERMANENT', startDate: '15/01/2026' })).toEqual([['startDate', 'Use the format YYYY-MM-DD']])
    expect(issues({ contractType: 'PERMANENT', startDate: '1960-01-01' })[0]?.[1]).toBe('Start date must be between 1970 and two years from now')
    expect(issues({ contractType: 'PERMANENT', startDate: '2099-01-01' })[0]?.[1]).toBe('Start date must be between 1970 and two years from now')
  })

  it('trims notes and limits their length', () => {
    const ok = createContractSchema.parse({ contractType: 'PERMANENT', startDate: '2026-01-15', notes: '  probation 3 months ' })
    expect(ok.notes).toBe('probation 3 months')
    expect(issues({ contractType: 'PERMANENT', startDate: '2026-01-15', notes: 'x'.repeat(501) })).toEqual([['notes', 'Notes can be at most 500 characters']])
  })
})

describe('updateContractSchema', () => {
  it('needs something to change', () => {
    expect(updateContractSchema.safeParse({}).success).toBe(false)
    expect(updateContractSchema.safeParse({ endDate: '2026-12-31' }).success).toBe(true)
    expect(updateContractSchema.safeParse({ notes: null }).success).toBe(true)
    expect(updateContractSchema.safeParse({ endDate: null }).success).toBe(true)
  })
  it('cannot change the type or start date: they are simply not read', () => {
    const parsed = updateContractSchema.parse({ endDate: '2026-12-31', contractType: 'PERMANENT', startDate: '2020-01-01' })
    expect(parsed).toEqual({ endDate: '2026-12-31' })
  })
})