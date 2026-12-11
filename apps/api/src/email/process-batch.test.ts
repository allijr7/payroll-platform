import { beforeEach, describe, expect, it } from 'vitest'
import { processBatch, type BatchDeps } from './process-batch.js'
import { FakeStore, FakeTransport, message } from './test-fakes.js'

const START = new Date('2026-11-02T07:00:00.000Z')
let clock: Date
let store: FakeStore
let transport: FakeTransport
let logs: string[]
const config = { from: 'Payroll <payroll@acme.test>', baseUrl: 'https://payroll.acme.test', dailyLimit: 300, batchSize: 20, maxAttempts: 6 }
const deps = (overrides: Partial<BatchDeps['config']> = {}): BatchDeps => ({ store, transport, config: { ...config, ...overrides }, now: () => clock, log: (m) => logs.push(m) })
const advance = (seconds: number) => { clock = new Date(clock.getTime() + seconds * 1000) }
const err = (props: Record<string, unknown>) => Object.assign(new Error(String(props.message ?? 'boom')), props)

beforeEach(() => { clock = new Date(START); store = new FakeStore(); transport = new FakeTransport(); logs = [] })

describe('sending what is due', () => {
  it('sends an email to the login address, with a link, and records that it was sent', async () => {
    const row = store.add(message(), clock)
    const summary = await processBatch(deps())
    expect(summary).toMatchObject({ claimed: 1, sent: 1, retried: 0, failed: 0, skipped: 0 })
    expect(transport.sent).toHaveLength(1)
    expect(transport.sent[0]).toMatchObject({ from: 'Payroll <payroll@acme.test>', to: 'wanjiru@acme.test', subject: 'Your payslip for October 2026 is ready' })
    expect(transport.sent[0]!.text).toContain('https://payroll.acme.test/payslips/0199a000-0000-7000-8000-0000000000f1/0199a000-0000-7000-8000-0000000000e1')
    expect(store.get(row.id)).toMatchObject({ status: 'SENT', attempts: 1, sentTo: 'wanjiru@acme.test', sentAt: START, messageId: '<id-1@test>', lastError: null })
  })

  it('sends nothing twice: a second round finds nothing left to do', async () => {
    store.add(message(), clock)
    await processBatch(deps())
    const again = await processBatch(deps())
    expect(again.claimed).toBe(0)
    expect(transport.sent).toHaveLength(1)
  })

  it('does not send anything that is not due yet', async () => {
    store.add(message(), new Date(clock.getTime() + 60_000))
    expect((await processBatch(deps())).claimed).toBe(0)
    advance(61)
    expect((await processBatch(deps())).sent).toBe(1)
  })

  it('sends at most one batch at a time, oldest first', async () => {
    for (let i = 0; i < 5; i++) store.add(message({ toEmail: `p${i}@acme.test` }), new Date(clock.getTime() - (5 - i) * 1000))
    const summary = await processBatch(deps({ batchSize: 2 }))
    expect(summary.sent).toBe(2)
    expect(transport.sent.map((m) => m.to)).toEqual(['p0@acme.test', 'p1@acme.test'])
    expect(store.rows.filter((r) => r.status === 'PENDING')).toHaveLength(3)
  })
})

describe('nobody to send it to', () => {
  it('skips, with the reason, an email for someone whose login is switched off', async () => {
    const row = store.add(message({ recipientActive: false }), clock)
    expect(await processBatch(deps())).toMatchObject({ skipped: 1, sent: 0 })
    expect(store.get(row.id)).toMatchObject({ status: 'SKIPPED', lastError: "The recipient's login is switched off." })
    expect(transport.sent).toHaveLength(0)
  })

  it('skips an email with no address, and one whose notification has gone', async () => {
    const noAddress = store.add(message({ toEmail: null }), clock)
    const gone = store.add(null, clock)
    expect((await processBatch(deps())).skipped).toBe(2)
    expect(store.get(noAddress.id).lastError).toBe('The recipient has no email address.')
    expect(store.get(gone.id).status).toBe('SKIPPED')
  })
})

describe('when sending fails', () => {
  it('tries again later after a temporary failure, and the email is not lost', async () => {
    const row = store.add(message(), clock)
    transport.failures.set('wanjiru@acme.test', [err({ responseCode: 451, response: '451 Try again later' })])
    expect(await processBatch(deps())).toMatchObject({ retried: 1, sent: 0 })
    expect(store.get(row.id)).toMatchObject({ status: 'PENDING', attempts: 1, nextAttemptAt: new Date(START.getTime() + 60_000) })
    expect(store.get(row.id).lastError).toContain('try again later')

    expect((await processBatch(deps())).claimed).toBe(0) // not yet: it was told to wait a minute
    advance(60)
    expect(await processBatch(deps())).toMatchObject({ sent: 1 })
    expect(store.get(row.id)).toMatchObject({ status: 'SENT', attempts: 2, lastError: null })
  })

  it('waits longer after each failure: a minute, five minutes, half an hour', async () => {
    const row = store.add(message(), clock)
    transport.failures.set('wanjiru@acme.test', [err({ code: 'ETIMEDOUT' }), err({ code: 'ETIMEDOUT' }), err({ code: 'ETIMEDOUT' })])
    const waits: number[] = []
    for (let i = 0; i < 3; i++) {
      await processBatch(deps())
      waits.push((store.get(row.id).nextAttemptAt.getTime() - clock.getTime()) / 1000)
      clock = store.get(row.id).nextAttemptAt
    }
    expect(waits).toEqual([60, 300, 1800])
  })

  it('gives up straight away on an address that does not exist, and says why', async () => {
    const row = store.add(message(), clock)
    transport.failures.set('wanjiru@acme.test', [err({ responseCode: 550, response: '550 No such user' })])
    expect(await processBatch(deps())).toMatchObject({ failed: 1, retried: 0 })
    expect(store.get(row.id)).toMatchObject({ status: 'FAILED', attempts: 1 })
    expect(store.get(row.id).lastError).toContain('550')
  })

  it('gives up after the last attempt, saying so', async () => {
    const row = store.add(message(), clock)
    transport.failures.set('wanjiru@acme.test', Array.from({ length: 3 }, () => err({ code: 'ECONNREFUSED' })))
    for (let i = 0; i < 3; i++) { await processBatch(deps({ maxAttempts: 3 })); clock = new Date(clock.getTime() + 24 * 3600 * 1000) }
    expect(store.get(row.id).status).toBe('FAILED')
    expect(store.get(row.id).attempts).toBe(3)
    expect(store.get(row.id).lastError).toContain('Gave up after 3 attempts')
    expect(transport.sent).toHaveLength(0)
  })

  it('keeps an email whose only problem is wrong login settings, so it can go once they are fixed', async () => {
    const row = store.add(message(), clock)
    transport.failures.set('wanjiru@acme.test', [err({ code: 'EAUTH', responseCode: 535 })])
    await processBatch(deps())
    expect(store.get(row.id).status).toBe('PENDING')
    expect(store.get(row.id).lastError).toContain('SMTP_USER and SMTP_PASSWORD')
  })

  it('does not let one failure hold up the others in the same round', async () => {
    store.add(message({ toEmail: 'bad@acme.test' }), clock)
    store.add(message({ toEmail: 'good1@acme.test' }), clock)
    store.add(message({ toEmail: 'good2@acme.test' }), clock)
    transport.failures.set('bad@acme.test', [err({ responseCode: 550 })])
    expect(await processBatch(deps())).toMatchObject({ claimed: 3, sent: 2, failed: 1 })
    expect(transport.sent.map((m) => m.to)).toEqual(['good1@acme.test', 'good2@acme.test'])
  })

  it('never logs anything that looks like an amount or a password', async () => {
    store.add(message(), clock)
    transport.failures.set('wanjiru@acme.test', [err({ responseCode: 451 })])
    await processBatch(deps())
    expect(logs.join(' ')).not.toMatch(/KES|password/i)
  })
})

describe('the daily limit', () => {
  it('sends only what the limit allows, and leaves the rest waiting', async () => {
    for (let i = 0; i < 5; i++) store.add(message({ toEmail: `p${i}@acme.test` }), clock)
    const summary = await processBatch(deps({ dailyLimit: 3 }))
    expect(summary.sent).toBe(3)
    expect(store.rows.filter((r) => r.status === 'PENDING')).toHaveLength(2)
    const next = await processBatch(deps({ dailyLimit: 3 }))
    expect(next).toMatchObject({ claimed: 0, atDailyLimit: true })
  })

  it('carries on once the 24 hours since the earliest ones have passed', async () => {
    for (let i = 0; i < 5; i++) store.add(message({ toEmail: `p${i}@acme.test` }), clock)
    await processBatch(deps({ dailyLimit: 3 }))
    advance(24 * 3600 + 1)
    expect((await processBatch(deps({ dailyLimit: 3 }))).sent).toBe(2)
    expect(transport.sent).toHaveLength(5)
  })

  it('counts only emails that were really sent, not failures', async () => {
    store.add(message({ toEmail: 'bad@acme.test' }), clock)
    transport.failures.set('bad@acme.test', [err({ responseCode: 550 })])
    await processBatch(deps({ dailyLimit: 1 }))
    store.add(message({ toEmail: 'good@acme.test' }), clock)
    expect((await processBatch(deps({ dailyLimit: 1 }))).sent).toBe(1)
  })
})

describe('a worker that stopped halfway', () => {
  it('puts back an email that was picked up and never finished, and sends it', async () => {
    const row = store.add(message(), clock)
    await store.claim(10, clock, 300) // a worker picks it up... and then dies
    expect(store.get(row.id).status).toBe('SENDING')
    expect((await processBatch(deps())).claimed).toBe(0) // still within its five minutes: leave it alone
    advance(301)
    expect(await processBatch(deps())).toMatchObject({ released: 1, sent: 1 })
    expect(store.get(row.id)).toMatchObject({ status: 'SENT', attempts: 2 })
  })

  it('gives up on one that keeps killing the worker, rather than trying forever', async () => {
    const row = store.add(message(), clock)
    for (let i = 0; i < 3; i++) { await store.claim(10, clock, 300); advance(301); await store.releaseStale(clock, 3) }
    expect(store.get(row.id).status).toBe('FAILED')
    expect(store.get(row.id).lastError).toContain('stopped while sending')
  })

  it('does not let a slow worker overwrite the result once someone else has taken the email over', async () => {
    const row = store.add(message(), clock)
    await store.claim(10, clock, 300)
    advance(301)
    await store.releaseStale(clock, 6) // another worker's round puts it back...
    await store.claim(10, clock, 300) // ...and takes it again
    expect(await store.markSent(row.id, { sentTo: 'x', messageId: null, at: clock })).toBe(true) // the new owner finishes
    expect(await store.markFailed(row.id, 'late result from the slow one')).toBe(false) // and the slow one is ignored
    expect(store.get(row.id).status).toBe('SENT')
  })
})