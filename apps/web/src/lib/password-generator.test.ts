import { describe, expect, it } from 'vitest'
import { passwordSchema } from '@payroll/validation'
import { generatePassword, secureRandomInt } from './password-generator'

describe('generatePassword', () => {
  it('makes a password the sign-in rules accept', () => {
    for (let i = 0; i < 50; i++) expect(passwordSchema.safeParse(generatePassword()).success).toBe(true)
  })

  it('has the requested length', () => {
    expect(generatePassword()).toHaveLength(16)
    expect(generatePassword(24)).toHaveLength(24)
  })

  it('never uses look-alike characters', () => {
    const many = Array.from({ length: 200 }, () => generatePassword(32)).join('')
    expect(many).not.toMatch(/[0O1lI]/)
    expect(many).toMatch(/^[A-Za-z0-9]+$/)
  })

  it('does not repeat itself', () => {
    expect(new Set(Array.from({ length: 200 }, () => generatePassword())).size).toBe(200)
  })

  it('uses the random source it is given, one pick per character', () => {
    const picks: number[] = []
    const result = generatePassword(5, (max) => {
      picks.push(max)
      return 0
    })
    expect(result).toBe('AAAAA')
    // 24 capitals (no I, O) + 25 lowercase (no l) + the digits 2 to 9 = 57 characters to choose from
    expect(picks).toEqual([57, 57, 57, 57, 57])
  })
})

describe('secureRandomInt', () => {
  it('stays inside the range and eventually reaches every value', () => {
    const seen = new Set<number>()
    for (let i = 0; i < 2000; i++) {
      const value = secureRandomInt(6)
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(6)
      seen.add(value)
    }
    expect(seen.size).toBe(6)
  })
})
