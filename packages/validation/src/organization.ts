import { z } from 'zod'

// KRA PIN: a letter (A for individuals, P for companies), nine digits, then a letter
export const kraPinSchema = z
  .string('KRA PIN is required')
  .trim()
  .toUpperCase()
  .regex(/^[AP]\d{9}[A-Z]$/, 'KRA PIN must look like P051234567A')

const registrationNumber = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} cannot be empty`)
    .max(30, `${label} is too long`)
    .regex(/^[A-Za-z0-9/-]+$/, `${label} may only contain letters, numbers, / and -`)

const name = (label: string) => z.string().trim().min(1, `${label} is required`).max(120, `${label} is too long`)

// null clears an optional field; leaving a field out leaves it unchanged
export const updateOrganizationSchema = z
  .object({
    name: name('Name').optional(),
    kraPin: kraPinSchema.nullable().optional(),
    nssfEmployerNumber: registrationNumber('NSSF employer number').nullable().optional(),
    shaEmployerNumber: registrationNumber('SHA employer number').nullable().optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'Provide at least one field to change',
  })
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>

export const createDepartmentSchema = z.object({ name: name('Department name') })
export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>

export const updateDepartmentSchema = z
  .object({ name: name('Department name').optional(), isActive: z.boolean().optional() })
  .refine((value) => value.name !== undefined || value.isActive !== undefined, {
    message: 'Provide a name or isActive',
  })
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>
