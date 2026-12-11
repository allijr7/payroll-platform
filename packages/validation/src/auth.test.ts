import { describe, expect, it } from 'vitest'
import { emailSchema, loginSchema, passwordSchema } from './auth'

describe('emailSchema', () => {
  it('trims and lower-cases', () => {
    expect(emailSchema.parse('  Admin@Example.COM ')).toBe('admin@example.com')
  })
  it('rejects things that are not emails', () => {
    expect(emailSchema.safeParse('not-an-email').success).toBe(false)
  })
})

describe('passwordSchema', () => {
  it('accepts a 12 character password', () => {
    expect(passwordSchema.safeParse('correct-horse').success).toBe(true)
  })
  it('rejects short passwords', () => {
    expect(passwordSchema.safeParse('short').success).toBe(false)
  })
  it('rejects passwords over 72 bytes (bcrypt limit)', () => {
    expect(passwordSchema.safeParse('a'.repeat(73)).success).toBe(false)
    expect(passwordSchema.safeParse('a'.repeat(72)).success).toBe(true)
    expect(passwordSchema.safeParse('é'.repeat(37)).success).toBe(false) // 74 bytes
  })
})

describe('loginSchema', () => {
  it('normalises the email and keeps the password untouched', () => {
    const parsed = loginSchema.parse({ email: ' A@B.co ', password: ' spaces kept ' })
    expect(parsed).toEqual({ email: 'a@b.co', password: ' spaces kept ' })
  })
  it('does not apply the password-strength rules at login', () => {
    expect(loginSchema.safeParse({ email: 'a@b.co', password: 'x' }).success).toBe(true)
  })
  it('requires both fields', () => {
    expect(loginSchema.safeParse({ email: 'a@b.co' }).success).toBe(false)
    expect(loginSchema.safeParse({}).success).toBe(false)
  })
})

import { createUserSchema, listAuditLogsSchema, updateUserSchema } from './users'

describe('createUserSchema', () => {
  it('accepts a valid new user and normalises the email', () => {
    const parsed = createUserSchema.parse({ email: 'HR@Acme.com', role: 'HR_OFFICER', password: 'a-long-enough-pass' })
    expect(parsed.email).toBe('hr@acme.com')
  })
  it('rejects unknown roles and weak passwords', () => {
    expect(createUserSchema.safeParse({ email: 'a@b.co', role: 'SUPERUSER', password: 'a-long-enough-pass' }).success).toBe(false)
    expect(createUserSchema.safeParse({ email: 'a@b.co', role: 'ADMIN', password: 'short' }).success).toBe(false)
  })
})

describe('updateUserSchema', () => {
  it('needs at least one change', () => {
    expect(updateUserSchema.safeParse({}).success).toBe(false)
    expect(updateUserSchema.safeParse({ isActive: false }).success).toBe(true)
    expect(updateUserSchema.safeParse({ role: 'APPROVER' }).success).toBe(true)
  })
})

describe('listAuditLogsSchema', () => {
  it('defaults the page size and caps it', () => {
    expect(listAuditLogsSchema.parse({}).limit).toBe(50)
    expect(listAuditLogsSchema.safeParse({ limit: '500' }).success).toBe(false)
    expect(listAuditLogsSchema.parse({ limit: '10' }).limit).toBe(10)
  })
})
