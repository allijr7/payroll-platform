import { describe, expect, it } from 'vitest'
import { createDepartmentSchema, kraPinSchema, updateDepartmentSchema, updateOrganizationSchema } from './organization'

describe('kraPinSchema', () => {
  it('accepts a company PIN and upper-cases it', () => {
    expect(kraPinSchema.parse(' p051234567a ')).toBe('P051234567A')
  })
  it('accepts an individual PIN', () => {
    expect(kraPinSchema.safeParse('A012345678Z').success).toBe(true)
  })
  it.each(['P05123456A', 'X051234567A', 'P0512345678', '051234567A', ''])('rejects %s', (bad) => {
    expect(kraPinSchema.safeParse(bad).success).toBe(false)
  })
})

describe('updateOrganizationSchema', () => {
  it('needs at least one field', () => {
    expect(updateOrganizationSchema.safeParse({}).success).toBe(false)
  })
  it('lets null clear an optional field', () => {
    expect(updateOrganizationSchema.parse({ kraPin: null })).toEqual({ kraPin: null })
  })
  it('trims the name and rejects an empty one', () => {
    expect(updateOrganizationSchema.parse({ name: '  UrbanLink  ' }).name).toBe('UrbanLink')
    expect(updateOrganizationSchema.safeParse({ name: '   ' }).success).toBe(false)
  })
})

describe('department schemas', () => {
  it('trims names', () => {
    expect(createDepartmentSchema.parse({ name: '  Finance ' }).name).toBe('Finance')
  })
  it('needs a name or isActive to update', () => {
    expect(updateDepartmentSchema.safeParse({}).success).toBe(false)
    expect(updateDepartmentSchema.safeParse({ isActive: false }).success).toBe(true)
  })
})
