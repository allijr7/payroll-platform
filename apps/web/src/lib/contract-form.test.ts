import { describe, expect, it } from 'vitest'
import { createContractSchema, updateContractSchema } from '@payroll/validation'
import { CONTRACT_FIELDS, readContractValues, toCreateContractInput, toUpdateContractInput } from './contract-form'

const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) data.set(key, value)
  return data
}

describe('readContractValues', () => {
  it('reads the four fields exactly as typed and ignores anything else', () => {
    const values = readContractValues(form({ contractType: 'PERMANENT', startDate: ' 2026-01-15', employeeId: 'x', role: 'ADMIN' }))
    expect(Object.keys(values)).toEqual([...CONTRACT_FIELDS])
    expect(values).toEqual({ contractType: 'PERMANENT', startDate: ' 2026-01-15', endDate: '', notes: '' })
  })
})

describe('toCreateContractInput', () => {
  it('leaves blanks out and trims the rest', () => {
    expect(toCreateContractInput({ contractType: 'PERMANENT', startDate: ' 2026-01-15 ', endDate: '', notes: '   ' })).toEqual({
      contractType: 'PERMANENT',
      startDate: '2026-01-15',
    })
  })

  it('works with the shared rules: a blank end date is fine for a permanent contract, not a fixed-term one', () => {
    const permanent = toCreateContractInput({ contractType: 'PERMANENT', startDate: '2026-01-15', endDate: '', notes: '' })
    expect(createContractSchema.safeParse(permanent).success).toBe(true)
    const fixed = toCreateContractInput({ contractType: 'FIXED_TERM', startDate: '2026-01-15', endDate: '', notes: '' })
    expect(createContractSchema.safeParse(fixed).success).toBe(false)
  })
})

describe('toUpdateContractInput', () => {
  it('turns blank boxes into null so they are cleared', () => {
    expect(toUpdateContractInput({ endDate: '', notes: '  ' })).toEqual({ endDate: null, notes: null })
    expect(toUpdateContractInput({ endDate: ' 2026-12-31 ', notes: ' renewed ' })).toEqual({ endDate: '2026-12-31', notes: 'renewed' })
  })

  it('always satisfies the shared "something to change" rule, even when both are cleared', () => {
    expect(updateContractSchema.safeParse(toUpdateContractInput({ endDate: '', notes: '' })).success).toBe(true)
  })

  it('never includes the type or the start date', () => {
    expect(Object.keys(toUpdateContractInput({ contractType: 'PERMANENT', startDate: '2020-01-01', endDate: '', notes: '' }))).toEqual(['endDate', 'notes'])
  })
})