import { createPrismaClient } from '@payroll/database'
import { loadEmailConfig } from './email/config.js'
import { createEmailOutboxStore } from './email/outbox.store.js'
import { createSmtpTransport } from './email/smtp-transport.js'
import { runWorkerLoop } from './email/worker-loop.js'

// The email worker: a separate program from the API. It sends what is waiting in the email outbox, records the
// result of each, and keeps going until stopped. Start it with:  pnpm --filter @payroll/api worker
const log = (message: string) => console.log(`${new Date().toISOString()} [email worker] ${message}`)

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) {
  console.error('DATABASE_URL is not set.')
  process.exit(1)
}

let config
try {
  config = loadEmailConfig(process.env)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
if (!config) {
  log('Email is switched off (SMTP_HOST is not set), so there is nothing to do. Emails will wait in the outbox until it is switched on.')
  process.exit(0)
}

const db = createPrismaClient(databaseUrl)
const transport = createSmtpTransport(config.smtp)
const controller = new AbortController()
const stop = () => { log('stopping after the email in hand...'); controller.abort() }
process.on('SIGINT', stop)
process.on('SIGTERM', stop)

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => { clearTimeout(timer); resolve() }, { once: true })
  })

try {
  await transport.verify()
  log(`connected to ${config.smtp.host}:${config.smtp.port}. Sending up to ${config.dailyLimit} a day.`)
} catch (error) {
  // Carry on: the email server may just be briefly unreachable, and nothing is lost while it is
  log(`could not verify the email server (${error instanceof Error ? error.message : String(error)}). Will keep trying.`)
}

await runWorkerLoop({
  batch: { store: createEmailOutboxStore(db), transport, config, now: () => new Date(), log },
  pollSeconds: config.pollSeconds,
  signal: controller.signal,
  sleep,
  log,
})

transport.close()
await db.$disconnect()
log('stopped.')