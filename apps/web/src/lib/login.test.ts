import { describe, expect, it, vi } from 'vitest'
import { attemptLogin } from './login'

const form = (email: string, password: string) => {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  return data
}

const success = { ok: true as const, data: { accessToken: 'tok', expiresInSeconds: 3600 } as never }

describe('attemptLogin', () => {
  it('returns the session when the API accepts the login', async () => {
    const post = vi.fn().mockResolvedValue(success)
    const result = await attemptLogin(form('  Admin@Acme.co.ke ', 'secret-password'), post)
    expect(result).toEqual({ session: { token: 'tok', expiresInSeconds: 3600 } })
    // the email is cleaned up before it is sent
    expect(post).toHaveBeenCalledWith('/auth/login', { email: 'admin@acme.co.ke', password: 'secret-password' })
  })

  it('reports field errors without calling the API', async () => {
    const post = vi.fn()
    const result = await attemptLogin(form('not-an-email', ''), post)
    expect(post).not.toHaveBeenCalled()
    expect(result).toMatchObject({
      state: { fieldErrors: { email: 'Enter a valid email address', password: 'Password is required' }, email: 'not-an-email' },
    })
  })

  it('gives one message for wrong credentials and keeps the email', async () => {
    const result = await attemptLogin(form('a@b.co', 'wrong-password'), vi.fn().mockResolvedValue({ ok: false, status: 401 }))
    expect(result).toEqual({ state: { error: 'Invalid email or password.', email: 'a@b.co' } })
  })

  it('says so when the server cannot be reached', async () => {
    const result = await attemptLogin(form('a@b.co', 'x'), vi.fn().mockResolvedValue({ ok: false, status: 0 }))
    expect(result).toMatchObject({ state: { error: expect.stringContaining('Could not reach the server') } })
  })

  it('does not leak details for other failures', async () => {
    const result = await attemptLogin(form('a@b.co', 'x'), vi.fn().mockResolvedValue({ ok: false, status: 500 }))
    expect(result).toEqual({ state: { error: 'Something went wrong. Please try again.', email: 'a@b.co' } })
  })
})
