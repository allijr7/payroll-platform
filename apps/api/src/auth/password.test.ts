import { describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword } from './password.js'

describe('passwords', () => {
  it('verifies the right password and rejects a wrong one', async () => {
    const hash = await hashPassword('correct-horse-battery')
    expect(await verifyPassword('correct-horse-battery', hash)).toBe(true)
    expect(await verifyPassword('wrong-horse-battery', hash)).toBe(false)
  })

  it('never stores the plain password and salts every hash', async () => {
    const a = await hashPassword('same-password-123')
    const b = await hashPassword('same-password-123')
    expect(a).not.toContain('same-password-123')
    expect(a).not.toBe(b)
    expect(a.startsWith('$2')).toBe(true)
  })
})
