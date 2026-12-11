import request from 'supertest'
import { beforeAll, describe, expect, it } from 'vitest'
import { hashPassword } from './auth/password.js'
import { ORG_A, createHarness, makeUser } from './test/harness.js'

const PASSWORD = 'correct-horse-battery'
let hash: string
beforeAll(async () => {
  hash = await hashPassword(PASSWORD)
})

const harness = (overrides = {}) =>
  createHarness(
    [makeUser(ORG_A, 'ADMIN', 'admin@example.com', hash), { ...makeUser(ORG_A, 'EMPLOYEE', 'gone@example.com', hash), isActive: false }],
    overrides,
  )

describe('health', () => {
  it('GET /health reports the process is running', async () => {
    const res = await request(harness().app).get('/health')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ status: 'ok' })
  })

  it('GET /ready is ready when the database answers', async () => {
    const res = await request(harness().app).get('/ready')
    expect(res.body).toEqual({ status: 'ready' })
  })

  it('GET /ready returns 503 without leaking details when the database is down', async () => {
    const res = await request(
      harness({ checkDatabase: async () => { throw new Error('connection refused: postgresql://user:secret@host/db') } }).app,
    ).get('/ready')
    expect(res.status).toBe(503)
    expect(res.body).toEqual({ status: 'unavailable' })
    expect(JSON.stringify(res.body)).not.toContain('secret')
  })
})

describe('error conventions', () => {
  it('unknown routes return a JSON 404', async () => {
    const res = await request(harness().app).get('/nope')
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Route not found' } })
  })

  it('malformed JSON returns a JSON 400', async () => {
    const res = await request(harness().app).post('/auth/login').set('Content-Type', 'application/json').send('{"email": ')
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('INVALID_JSON')
  })

  it('unexpected errors become a generic 500 with no internals', async () => {
    const h = harness()
    h.userRepo.findByEmail = async () => { throw new Error('db password is hunter2') }
    const res = await request(h.app).post('/auth/login').send({ email: 'admin@example.com', password: PASSWORD })
    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } })
    expect(JSON.stringify(res.body)).not.toContain('hunter2')
  })
})

describe('POST /auth/login', () => {
  it('returns a token and the user for correct credentials', async () => {
    const h = harness()
    const res = await request(h.app).post('/auth/login').send({ email: 'admin@example.com', password: PASSWORD })
    expect(res.status).toBe(200)
    expect(res.body.tokenType).toBe('Bearer')
    expect(res.body.expiresInSeconds).toBe(3600)
    expect(res.body.user).toEqual({ id: h.users[0]!.id, email: 'admin@example.com', role: 'ADMIN', organizationId: ORG_A })
    expect(JSON.stringify(res.body)).not.toContain('passwordHash')
  })

  it('treats the email case-insensitively', async () => {
    const res = await request(harness().app).post('/auth/login').send({ email: '  ADMIN@Example.com ', password: PASSWORD })
    expect(res.status).toBe(200)
  })

  it('gives the same 401 for a wrong password, an unknown email and a deactivated user', async () => {
    for (const body of [
      { email: 'admin@example.com', password: 'wrong-password-123' },
      { email: 'nobody@example.com', password: PASSWORD },
      { email: 'gone@example.com', password: PASSWORD },
    ]) {
      const res = await request(harness().app).post('/auth/login').send(body)
      expect(res.status).toBe(401)
      expect(res.body).toEqual({ error: { code: 'UNAUTHORIZED', message: 'Invalid email or password' } })
    }
  })

  it('rejects an invalid body with field-level details', async () => {
    const res = await request(harness().app).post('/auth/login').send({ email: 'not-an-email' })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toEqual(expect.arrayContaining(['email', 'password']))
  })
})

describe('GET /auth/me', () => {
  const loginToken = async (h: ReturnType<typeof harness>) =>
    (await request(h.app).post('/auth/login').send({ email: 'admin@example.com', password: PASSWORD })).body.accessToken as string

  it('requires a token', async () => {
    expect((await request(harness().app).get('/auth/me')).status).toBe(401)
  })

  it('rejects a bad token', async () => {
    expect((await request(harness().app).get('/auth/me').set('Authorization', 'Bearer nonsense')).status).toBe(401)
  })

  it('returns the current user for a valid token', async () => {
    const h = harness()
    const res = await request(h.app).get('/auth/me').set('Authorization', `Bearer ${await loginToken(h)}`)
    expect(res.status).toBe(200)
    expect(res.body.user).toMatchObject({ email: 'admin@example.com', role: 'ADMIN' })
  })

  it('stops working as soon as the user is deactivated', async () => {
    const h = harness()
    const token = await loginToken(h)
    h.users[0]!.isActive = false
    expect((await request(h.app).get('/auth/me').set('Authorization', `Bearer ${token}`)).status).toBe(401)
  })

  it('uses the current role from the database, not the one inside the token', async () => {
    const h = harness()
    const token = await loginToken(h)
    h.users[0]!.role = 'EMPLOYEE'
    const res = await request(h.app).get('/auth/me').set('Authorization', `Bearer ${token}`)
    expect(res.body.user.role).toBe('EMPLOYEE')
  })
})
