import { z } from 'zod'
import { EMPLOYMENT_STATUSES } from '@payroll/contracts'
import { emailSchema } from './auth'
import { kraPinSchema } from './organization'

const yearsFromToday = (years: number) => {
  const d = new Date()
  d.setUTCFullYear(d.getUTCFullYear() + years)
  return d.toISOString().slice(0, 10)
}

// A calendar date as YYYY-MM-DD (no time, so no time-zone surprises)
const dateSchema = z.iso.date('Use the format YYYY-MM-DD')

const name = (label: string) =>
  z
    .string(`${label} is required`)
    .trim()
    .min(1, `${label} is required`)
    .max(60, `${label} is too long`)
    .regex(/^\p{L}[\p{L}\p{M}' .-]*$/u, `${label} may only contain letters, spaces, apostrophes, dots and hyphens`)

export const employeeNumberSchema = z
  .string('Employee number is required')
  .trim()
  .toUpperCase()
  .min(1, 'Employee number is required')
  .max(20, 'Employee number is too long')
  .regex(/^[A-Z0-9/-]+$/, 'Employee number may only contain letters, numbers, / and -')

// Kenyan national IDs have 7 or 8 digits; passports and alien IDs mix letters and numbers.
export const nationalIdSchema = z
  .string('ID number is required')
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{6,12}$/, 'ID number must be 6 to 12 letters or digits')

export const nssfNumberSchema = z.string().trim().regex(/^\d{4,15}$/, 'NSSF number must be 4 to 15 digits')

export const shaNumberSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9/-]{4,20}$/, 'SHA number must be 4 to 20 letters, digits, / or -')

// Accepts 0712 345 678, 0112345678, +254712345678 or 254712345678 and stores +254712345678
export const kenyanPhoneSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s()-]/g, ''))
  .pipe(
    z
      .string()
      .regex(/^(?:\+?254|0)([17]\d{8})$/, 'Enter a Kenyan mobile number such as 0712 345 678')
      .transform((value) => `+254${value.replace(/^(?:\+?254|0)/, '')}`),
  )

const jobTitleSchema = z.string('Job title is required').trim().min(1, 'Job title is required').max(80, 'Job title is too long')

const dateOfBirthSchema = dateSchema.refine(
  (value) => value <= yearsFromToday(-16) && value >= yearsFromToday(-100),
  'Date of birth must make the employee between 16 and 100 years old',
)

// Hiring someone up to a year ahead is normal; further than that is almost certainly a typo
const hireDateSchema = z.string('Hire date is required').pipe(
  dateSchema.refine(
    (value) => value <= yearsFromToday(1) && value >= '1970-01-01',
    'Hire date must be between 1970 and one year from now',
  ),
)

export const createEmployeeSchema = z.object({
  employeeNumber: employeeNumberSchema,
  firstName: name('First name'),
  lastName: name('Last name'),
  nationalId: nationalIdSchema,
  kraPin: kraPinSchema,
  nssfNumber: nssfNumberSchema.optional(),
  shaNumber: shaNumberSchema.optional(),
  dateOfBirth: dateOfBirthSchema.optional(),
  email: emailSchema.optional(),
  phone: kenyanPhoneSchema.optional(),
  departmentId: z.uuid().optional(),
  jobTitle: jobTitleSchema,
  hireDate: hireDateSchema,
})
export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>

// Leaving a field out keeps it as is; null clears the fields that are optional.
export const updateEmployeeSchema = z
  .object({
    employeeNumber: employeeNumberSchema.optional(),
    firstName: name('First name').optional(),
    lastName: name('Last name').optional(),
    nationalId: nationalIdSchema.optional(),
    kraPin: kraPinSchema.optional(),
    nssfNumber: nssfNumberSchema.nullable().optional(),
    shaNumber: shaNumberSchema.nullable().optional(),
    dateOfBirth: dateOfBirthSchema.nullable().optional(),
    email: emailSchema.nullable().optional(),
    phone: kenyanPhoneSchema.nullable().optional(),
    departmentId: z.uuid().nullable().optional(),
    jobTitle: jobTitleSchema.optional(),
    hireDate: hireDateSchema.optional(),
    terminationDate: dateSchema.nullable().optional(),
    status: z.enum(EMPLOYMENT_STATUSES).optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'Provide at least one field to change',
  })
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>

export const listEmployeesSchema = z.object({
  status: z.enum(EMPLOYMENT_STATUSES).optional(),
  departmentId: z.uuid().optional(),
  search: z.string().trim().min(1).max(60).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.uuid().optional(),
})
export type ListEmployeesInput = z.infer<typeof listEmployeesSchema>

export const linkLoginSchema = z.object({ userId: z.uuid() })
export type LinkLoginInput = z.infer<typeof linkLoginSchema>

