import { describe, expect, it } from 'vitest'
import { runWorkerLoop } from './worker-loop.js'
import { FakeStore, FakeTransport, message } from './test-fakes.js'

const baseConfig = { from: 'a@b.test', baseUrl: 'https://x.test', dailyLimit: 300, batchSize: 2, maxAttempts: 6 }

// Runs the loop with a clock that only moves when it sleeps, and stops it after a set number of sleeps.
// `onSleep` lets a test make something happen while the worker is waiting.
function harness(options: { stopAfterSleeps: number; config?: Partial<typeof baseConfig>; onSleep?: (sleepNumber: number, h: ReturnType<typeof harness>) => void }) {
  const store = new FakeStore()
  const transport = new FakeTransport()
  const controller = new AbortController()
  const logs: string[] = []
  const sleeps: number[] = []
  let clock = new Date('2026-11-02T07:00:00.000Z')
  const h = {
    store, transport, logs, sleeps,
    now: () => clock,
    run: () => runWorkerLoop({
      batch: { store, transport, config: { ...baseConfig, ...options.config }, now: () => clock, log: (m) => logs.push(m) },
      pollSeconds: 10,
      signal: controller.signal,
      log: (m) => logs.push(m),
      sleep: async (ms) => {
        sleeps.push(ms)
        clock = new Date(clock.getTime() + ms)
        options.onSleep?.(sleeps.length, h)
        if (sleeps.length >= options.stopAfterSleeps) controller.abort()
      },
    }),
  }
  return h
}

describe('runWorkerLoop', () => {
  it('waits between rounds when there is nothing to send', async () => {
    const h = harness({ stopAfterSleeps: 3 })
    await h.run()
    expect(h.sleeps).toEqual([10_000, 10_000, 10_000])
  })

  it('carries straight on while there is work, and only waits once it is done', async () => {
    const h = harness({ stopAfterSleeps: 1 })
    for (let i = 0; i < 5; i++) h.store.add(message({ toEmail: `p${i}@acme.test` }), h.now())
    await h.run()
    expect(h.transport.sent).toHaveLength(5) // three rounds (two, two and one) with no waiting in between
    expect(h.sleeps).toHaveLength(1)
  })

  it('picks up an email that arrives while it is waiting', async () => {
    const h = harness({
      stopAfterSleeps: 3,
      onSleep: (n, self) => { if (n === 1) self.store.add(message({ toEmail: 'late@acme.test' }), self.now()) },
    })
    await h.run()
    expect(h.transport.sent.map((m) => m.to)).toEqual(['late@acme.test'])
    expect(h.sleeps.length).toBe(3) // idle, then it sent the new one, then idle again until told to stop
  })

  it('reports a problem and carries on, rather than dying', async () => {
    const h = harness({ stopAfterSleeps: 2 })
    let failures = 1
    const original = h.store.countSentSince.bind(h.store)
    h.store.countSentSince = async (since: Date) => { if (failures-- > 0) throw new Error('the database blinked'); return original(since) }
    h.store.add(message(), h.now())
    await h.run()
    expect(h.logs.join('\n')).toContain('the worker hit a problem and will try again: the database blinked')
    expect(h.transport.sent).toHaveLength(1) // and the next round sent it
  })

  it('stops as soon as it is told to, and not before', async () => {
    const h = harness({ stopAfterSleeps: 1 })
    await h.run()
    expect(h.sleeps).toHaveLength(1)
  })

  it('says when it has reached the daily limit, and waits for the rest', async () => {
    const h = harness({ stopAfterSleeps: 1, config: { dailyLimit: 1 } })
    h.store.add(message({ toEmail: 'a@acme.test' }), h.now())
    h.store.add(message({ toEmail: 'b@acme.test' }), h.now())
    await h.run()
    expect(h.transport.sent.map((m) => m.to)).toEqual(['a@acme.test'])
    expect(h.logs.join('\n')).toContain('daily sending limit reached')
    expect(h.store.rows.filter((r) => r.status === 'PENDING')).toHaveLength(1)
  })
})