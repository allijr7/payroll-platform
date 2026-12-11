import { describe, expect, it } from 'vitest'
import { createEmployeeSchema, kenyanPhoneSchema, nationalIdSchema, updateEmployeeSchema } from './employees'

const valid = {
  employeeNumber: 'emp-001',
  firstName: 'Wanjiru',
  lastName: "O'Brien-Kamau",
  nationalId: '12345678',
  kraPin: 'a012345678z',
  jobTitle: 'Driver',
  hireDate: '2026-01-15',
}

describe('createEmployeeSchema', () => {
  it('accepts a minimal employee and normalises it', () => {
    const parsed = createEmployeeSchema.parse(valid)
    expect(parsed.employeeNumber).toBe('EMP-001')
    expect(parsed.kraPin).toBe('A012345678Z')
  })

  it('accepts all the optional details', () => {
    const parsed = createEmployeeSchema.parse({
      ...valid,
      nssfNumber: '123456789',
      shaNumber: 'sha-0001',
      dateOfBirth: '1990-05-20',
      email: 'W@Example.com',
      phone: '0712 345 678',
      departmentId: '0199a000-0000-7000-8000-000000000001',
    })
    expect(parsed).toMatchObject({ shaNumber: 'SHA-0001', email: 'w@example.com', phone: '+254712345678' })
  })

  it.each([
    ['employeeNumber', ''],
    ['firstName', '   '],
    ['firstName', 'R2D2'],
    ['nationalId', '123'],
    ['kraPin', 'nope'],
    ['hireDate', '15/01/2026'],
    ['hireDate', '2026-02-30'],
    ['hireDate', '2099-01-01'],
    ['nssfNumber', 'abc'],
    ['dateOfBirth', '2020-01-01'], // too young
    ['dateOfBirth', '1800-01-01'],
    ['phone', '12345'],
    ['email', 'not-an-email'],
    ['departmentId', 'finance'],
  ])('rejects a bad %s (%s)', (field, value) => {
    expect(createEmployeeSchema.safeParse({ ...valid, [field]: value }).success).toBe(false)
  })

  it('requires the identifying fields', () => {
    for (const field of ['employeeNumber', 'firstName', 'lastName', 'nationalId', 'kraPin', 'jobTitle', 'hireDate']) {
      const { [field as keyof typeof valid]: _removed, ...rest } = valid
      expect(createEmployeeSchema.safeParse(rest).success).toBe(false)
    }
  })
})

describe('kenyanPhoneSchema', () => {
  it.each(['0712345678', '0112345678', '+254712345678', '254712345678', '0712-345-678', '(0712) 345 678'])(
    'normalises %s',
    (input) => {
      expect(kenyanPhoneSchema.parse(input)).toMatch(/^\+254[17]\d{8}$/)
    },
  )
  it.each(['0612345678', '+255712345678', '07123456', 'abc'])('rejects %s', (input) => {
    expect(kenyanPhoneSchema.safeParse(input).success).toBe(false)
  })
})

describe('nationalIdSchema', () => {
  it('accepts national IDs and passport numbers', () => {
    expect(nationalIdSchema.safeParse('12345678').success).toBe(true)
    expect(nationalIdSchema.parse('a1234567')).toBe('A1234567')
  })
})

describe('updateEmployeeSchema', () => {
  it('needs at least one change', () => {
    expect(updateEmployeeSchema.safeParse({}).success).toBe(false)
  })
  it('lets null clear optional fields but not required ones', () => {
    expect(updateEmployeeSchema.safeParse({ phone: null, departmentId: null, terminationDate: null }).success).toBe(true)
    expect(updateEmployeeSchema.safeParse({ kraPin: null }).success).toBe(false)
    expect(updateEmployeeSchema.safeParse({ firstName: null }).success).toBe(false)
  })
  it('accepts a status change with a termination date', () => {
    const parsed = updateEmployeeSchema.parse({ status: 'TERMINATED', terminationDate: '2026-09-30' })
    expect(parsed.status).toBe('TERMINATED')
  })
})

describe('messages for fields that are missing altogether', () => {
  it('says what is required instead of a technical type error', () => {
    const result = createEmployeeSchema.safeParse({})
    expect(result.success).toBe(false)
    if (!result.success) {
      const byField = Object.fromEntries(result.error.issues.map((issue) => [issue.path[0], issue.message]))
      expect(byField).toEqual({
        employeeNumber: 'Employee number is required',
        firstName: 'First name is required',
        lastName: 'Last name is required',
        nationalId: 'ID number is required',
        kraPin: 'KRA PIN is required',
        jobTitle: 'Job title is required',
        hireDate: 'Hire date is required',
      })
    }
  })
  it('still rejects a badly formatted hire date with the format hint', () => {
    const result = createEmployeeSchema.safeParse({
      employeeNumber: 'E1', firstName: 'A', lastName: 'B', nationalId: '12345678', kraPin: 'A012345678Z', jobTitle: 'J', hireDate: '15/01/2026',
    })
    expect(result.success).toBe(false)
    if (!result.success) expect(result.error.issues[0]?.message).toBe('Use the format YYYY-MM-DD')
  })
})
