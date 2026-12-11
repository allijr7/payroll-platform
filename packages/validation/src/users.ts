import { z } from 'zod'
import { USER_ROLES } from '@payroll/contracts'
import { emailSchema, passwordSchema } from './auth'

export const createUserSchema = z.object({
  email: emailSchema,
  role: z.enum(USER_ROLES),
  password: passwordSchema,
})
export type CreateUserInput = z.infer<typeof createUserSchema>

export const updateUserSchema = z
  .object({
    role: z.enum(USER_ROLES).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => value.role !== undefined || value.isActive !== undefined, {
    message: 'Provide a role or isActive',
  })
export type UpdateUserInput = z.infer<typeof updateUserSchema>

export const listAuditLogsSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.uuid().optional(),
})
export type ListAuditLogsInput = z.infer<typeof listAuditLogsSchema>
