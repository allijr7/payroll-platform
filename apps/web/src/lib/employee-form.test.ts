import { describe, expect, it } from 'vitest'
import { createEmployeeSchema } from '@payroll/validation'
import { EMPLOYEE_FIELDS, readValues, toEmployeeInput, toUpdateInput, withRequiredMessages } from './employee-form'

const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) data.set(key, value)
  return data
}

describe('readValues', () => {
  it('reads every field and keeps exactly what was typed', () => {
    const values = readValues(form({ firstName: '  Wanjiru ', kraPin: 'a012345678z' }))
    expect(Object.keys(values)).toEqual([...EMPLOYEE_FIELDS])
    expect(values.firstName).toBe('  Wanjiru ')
    expect(values.phone).toBe('')
  })
  it('ignores fields that are not part of the form', () => {
    expect(readValues(form({ role: 'ADMIN', organizationId: 'x' }))).not.toHaveProperty('role')
  })
})

describe('toEmployeeInput', () => {
  it('trims values and leaves blank ones out', () => {
    expect(toEmployeeInput({ firstName: '  Wanjiru ', lastName: '', phone: '   ', jobTitle: 'Driver' })).toEqual({
      firstName: 'Wanjiru',
      jobTitle: 'Driver',
    })
  })
})

const MINIMUM = {
  employeeNumber: 'emp-001',
  firstName: 'Wanjiru',
  lastName: 'Kamau',
  nationalId: '31415926',
  kraPin: 'a012345678z',
  nssfNumber: '',
  shaNumber: '',
  dateOfBirth: '',
  email: '',
  phone: '',
  departmentId: '',
  jobTitle: 'Driver',
  hireDate: '2026-01-15',
}

describe('the form against the shared employee schema', () => {
  it('accepts a form with only the required fields filled in', () => {
    const parsed = createEmployeeSchema.safeParse(toEmployeeInput(MINIMUM))
    expect(parsed.success).toBe(true)
    if (parsed.success) expect(parsed.data).toMatchObject({ employeeNumber: 'EMP-001', kraPin: 'A012345678Z' })
  })

  it('does not choke on blank optional boxes (the usual way a form breaks)', () => {
    expect(createEmployeeSchema.safeParse(MINIMUM).success).toBe(false) // sending the blanks as-is fails
    expect(createEmployeeSchema.safeParse(toEmployeeInput(MINIMUM)).success).toBe(true) // leaving them out works
  })

  it('points at the right field for each mistake', () => {
    const parsed = createEmployeeSchema.safeParse(
      toEmployeeInput({ ...MINIMUM, kraPin: 'nope', phone: '12345', dateOfBirth: '2024-01-01', hireDate: '15/01/2026' }),
    )
    expect(parsed.success).toBe(false)
    if (!parsed.success) {
      const fields = parsed.error.issues.map((issue) => issue.path[0])
      expect(fields).toEqual(expect.arrayContaining(['kraPin', 'phone', 'dateOfBirth', 'hireDate']))
    }
  })
})

describe('toUpdateInput (editing)', () => {
  const typed = { ...MINIMUM, nssfNumber: '  ', phone: '0722 000 111', email: '' }

  it('turns emptied optional boxes into null so the API clears them', () => {
    const input = toUpdateInput(typed)
    expect(input.nssfNumber).toBeNull()
    expect(input.email).toBeNull()
    expect(input.departmentId).toBeNull()
    expect(input.phone).toBe('0722 000 111')
  })

  it('keeps required boxes as typed, empty ones included, so they can be reported', () => {
    expect(toUpdateInput({ ...typed, firstName: '   ' }).firstName).toBe('')
  })

  it('covers every field of the form', () => {
    expect(Object.keys(toUpdateInput(typed))).toEqual([...EMPLOYEE_FIELDS])
  })
})

describe('withRequiredMessages', () => {
  it('replaces whatever the schema said with "<Label> is required" for empty required boxes', () => {
    const result = withRequiredMessages(
      { firstName: '', nationalId: ' ', kraPin: '', hireDate: '', phone: '' },
      { firstName: 'First name is required', nationalId: 'ID number must be 6 to 12 letters or digits', kraPin: 'KRA PIN must look like P051234567A', hireDate: 'Use the format YYYY-MM-DD' },
    )
    expect(result).toEqual({
      firstName: 'First name is required',
      nationalId: 'ID number is required',
      kraPin: 'KRA PIN is required',
      hireDate: 'Hire date is required',
      employeeNumber: 'Employee number is required',
      lastName: 'Last name is required',
      jobTitle: 'Job title is required',
    })
  })

  it('leaves errors on filled-in boxes alone', () => {
    expect(withRequiredMessages({ firstName: 'Amina', kraPin: 'nope' }, { kraPin: 'KRA PIN must look like P051234567A' }).kraPin).toBe(
      'KRA PIN must look like P051234567A',
    )
  })
})
