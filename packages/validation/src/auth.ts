import { z } from 'zod'

const utf8Bytes = (value: string) => new TextEncoder().encode(value).length

// Emails are stored and compared in lower case
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address'))

// Rules for CHOOSING a password. bcrypt only reads the first 72 bytes, so longer passwords are refused.
export const passwordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .refine((value) => utf8Bytes(value) <= 72, 'Password must be at most 72 bytes')

// Logging in does not re-apply the password rules; it only needs something to check
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string('Password is required').min(1, 'Password is required').max(200, 'Password is too long'),
})

export type LoginInput = z.infer<typeof loginSchema>

// Changing your own password: prove you know the current one, then choose a new one that differs
export const changePasswordSchema = z
  .object({
    currentPassword: z.string('Current password is required').min(1, 'Current password is required').max(200, 'Password is too long'),
    newPassword: z.string('New password is required').pipe(passwordSchema),
  })
  .refine((value) => value.newPassword !== value.currentPassword, {
    path: ['newPassword'],
    message: 'The new password must be different from the current one',
  })

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>