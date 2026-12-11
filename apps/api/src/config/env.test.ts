import { describe, expect, it } from 'vitest'
import { loadEnv } from './env.js'

const valid = {
  DATABASE_URL: 'postgresql://user:pw@localhost:5432/payroll_dev',
  JWT_SECRET: 'a-test-secret-that-is-at-least-32-characters-long',
}

describe('loadEnv', () => {
  it('applies defaults for NODE_ENV and PORT', () => {
    const env = loadEnv(valid)
    expect(env.NODE_ENV).toBe('development')
    expect(env.PORT).toBe(4000)
  })

  it('reads PORT as a number', () => {
    expect(loadEnv({ ...valid, PORT: '8080' }).PORT).toBe(8080)
  })

  it('defaults the login lifetime to 60 minutes', () => {
    expect(loadEnv(valid).JWT_EXPIRES_IN_MINUTES).toBe(60)
  })

  it('fails when DATABASE_URL is missing', () => {
    expect(() => loadEnv({ JWT_SECRET: valid.JWT_SECRET })).toThrow(/DATABASE_URL/)
  })

  it('fails when JWT_SECRET is missing or too short', () => {
    expect(() => loadEnv({ DATABASE_URL: valid.DATABASE_URL })).toThrow(/JWT_SECRET/)
    expect(() => loadEnv({ ...valid, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/)
  })

  it('rejects a DATABASE_URL that is not a postgres URL', () => {
    expect(() => loadEnv({ ...valid, DATABASE_URL: 'mysql://user:pw@localhost/db' })).toThrow(/DATABASE_URL/)
  })

  it('rejects an invalid PORT', () => {
    expect(() => loadEnv({ ...valid, PORT: 'abc' })).toThrow(/PORT/)
    expect(() => loadEnv({ ...valid, PORT: '70000' })).toThrow(/PORT/)
  })

  it('never prints secret values in the error message', () => {
    try {
      loadEnv({ ...valid, DATABASE_URL: 'not-a-url-but-secret-pw-123' })
    } catch (e) {
      expect(String(e)).not.toContain('secret-pw-123')
    }
  })
})
