import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UserRecord } from '../auth/auth.repository.js'
import { ORG_A, ORG_B, createHarness, makeUser, nextId } from '../test/harness.js'

let admin: UserRecord, hr: UserRecord, payroll: UserRecord, approver: UserRecord, staff: UserRecord, adminB: UserRecord
let h: ReturnType<typeof createHarness>

const as = async (who: UserRecord) => ({ Authorization: await h.bearer(who) })
const get = async (path: string, who: UserRecord) => request(h.app).get(path).set(await as(who))
const post = async (path: string, who: UserRecord) => request(h.app).post(path).set(await as(who))

let tick = 0
function email(status: 'PENDING' | 'SENDING' | 'SENT' | 'FAILED' | 'SKIPPED', options: { orgId?: string; to?: string; error?: string } = {}) {
  tick++
  const id = nextId()
  h.emailOutbox.push({
    id, organizationId: options.orgId ?? ORG_A, status, to: options.to ?? 'ann@a.example', kind: 'PAYSLIP_READY', period: '2026-10', attempts: status === 'FAILED' ? 6 : 1,
    lastError: status === 'FAILED' ? (options.error ?? 'The email server refused it permanently (550). No such user') : null,
    updatedAt: new Date(Date.UTC(2026, 10, 2, 7, 0, tick)).toISOString(), nextAttemptAt: null,
  })
  return id
}

beforeEach(() => {
  admin = makeUser(ORG_A, 'ADMIN', 'admin@a.example')
  hr = makeUser(ORG_A, 'HR_OFFICER', 'hr@a.example')
  payroll = makeUser(ORG_A, 'PAYROLL_OFFICER', 'payroll@a.example')
  approver = makeUser(ORG_A, 'APPROVER', 'approver@a.example')
  staff = makeUser(ORG_A, 'EMPLOYEE', 'staff@a.example')
  adminB = makeUser(ORG_B, 'ADMIN', 'admin@b.example')
  h = createHarness([admin, hr, payroll, approver, staff, adminB])
  tick = 0
})

describe('how email delivery is going', () => {
  it('counts every email by what became of it, and lists those that failed, newest first, with the reason', async () => {
    email('SENT'); email('SENT'); email('PENDING'); email('SKIPPED')
    const older = email('FAILED', { to: 'old@a.example' })
    const newer = email('FAILED', { to: 'new@a.example', error: 'Could not reach the email server (ETIMEDOUT).' })
    const res = await get('/email-outbox', admin)
    expect(res.status).toBe(200)
    expect(res.body.counts).toEqual({ PENDING: 1, SENDING: 0, SENT: 2, FAILED: 2, SKIPPED: 1 })
    expect(res.body.failed.map((f: { id: string }) => f.id)).toEqual([newer, older])
    expect(res.body.failed[0]).toMatchObject({ to: 'new@a.example', kind: 'PAYSLIP_READY', period: '2026-10', attempts: 6, lastError: 'Could not reach the email server (ETIMEDOUT).' })
  })

  it('shows a system with no email as all zeros and nothing failed', async () => {
    expect((await get('/email-outbox', admin)).body).toEqual({ counts: { PENDING: 0, SENDING: 0, SENT: 0, FAILED: 0, SKIPPED: 0 }, failed: [] })
  })

  it('lists only the 20 most recent failures, but counts them all', async () => {
    for (let i = 0; i < 25; i++) email('FAILED')
    const res = await get('/email-outbox', admin)
    expect(res.body.failed).toHaveLength(20)
    expect(res.body.counts.FAILED).toBe(25)
  })

  it('never shows another organization\'s emails', async () => {
    email('FAILED', { orgId: ORG_B, to: 'secret@b.example' })
    email('SENT', { orgId: ORG_B })
    const res = await get('/email-outbox', admin)
    expect(res.body.counts.FAILED).toBe(0)
    expect(res.body.failed).toEqual([])
    expect(JSON.stringify(res.body)).not.toContain('secret@b.example')
  })

  it('is for administrators only: not HR, payroll officers, approvers or employees', async () => {
    for (const who of [hr, payroll, approver, staff]) expect((await get('/email-outbox', who)).status).toBe(403)
    expect((await request(h.app).get('/email-outbox')).status).toBe(401)
  })
})

describe('trying a failed email again', () => {
  it('puts it back in the queue, due now, and says so in the audit log', async () => {
    const id = email('FAILED')
    const res = await post(`/email-outbox/${id}/retry`, admin)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ retried: true })
    const stored = h.emailOutbox.find((e) => e.id === id)!
    expect(stored).toMatchObject({ status: 'PENDING', attempts: 0, nextAttemptAt: '2026-11-14T10:00:00.000Z' })
    expect(h.auditRows.at(-1)).toMatchObject({ action: 'email.retried', entityType: 'EmailOutbox', entityId: id, actorUserId: admin.id })
    expect(JSON.stringify(h.auditRows.at(-1)!.metadata)).not.toContain('@')
  })

  it('will not touch an email that was sent, or one that is still in progress: only failed ones', async () => {
    for (const status of ['SENT', 'PENDING', 'SENDING', 'SKIPPED'] as const) {
      const id = email(status)
      const res = await post(`/email-outbox/${id}/retry`, admin)
      expect(res.status, status).toBe(404)
      expect(h.emailOutbox.find((e) => e.id === id)!.status).toBe(status)
    }
  })

  it('says "not found" for an unknown id, a bad id, or another organization\'s email', async () => {
    const mine = email('FAILED')
    const theirs = email('FAILED', { orgId: ORG_B })
    expect((await post(`/email-outbox/${nextId()}/retry`, admin)).status).toBe(404)
    expect((await post('/email-outbox/nope/retry', admin)).status).toBe(404)
    expect((await post(`/email-outbox/${theirs}/retry`, admin)).status).toBe(404)
    expect((await post(`/email-outbox/${mine}/retry`, adminB)).status).toBe(404)
    expect(h.emailOutbox.find((e) => e.id === theirs)!.status).toBe('FAILED')
  })

  it('is for administrators only', async () => {
    const id = email('FAILED')
    for (const who of [hr, payroll, approver, staff]) expect((await post(`/email-outbox/${id}/retry`, who)).status).toBe(403)
    expect((await request(h.app).post(`/email-outbox/${id}/retry`)).status).toBe(401)
    expect(h.emailOutbox.find((e) => e.id === id)!.status).toBe('FAILED')
  })
})