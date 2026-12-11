// Creates an organization and its first ADMIN user.
//   pnpm create-admin <email> "<Organization name>"
// The password is asked for with hidden input (or read from a single piped line, for scripts).
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { createPrismaClient } from '@payroll/database'
import { emailSchema, passwordSchema } from '@payroll/validation'
import { hashPassword } from '../src/auth/password.js'
import { loadEnv } from '../src/config/env.js'

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

async function readHidden(prompt: string): Promise<string> {
  let muted = false
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!muted) process.stdout.write(chunk)
      done()
    },
  })
  const rl = createInterface({ input: process.stdin, output, terminal: true })
  const pending = rl.question(prompt) // prints the prompt immediately
  muted = true // ...then hide what is typed
  const answer = await pending
  rl.close()
  process.stdout.write('\n')
  return answer
}

async function readPassword(): Promise<string> {
  if (!process.stdin.isTTY) {
    const rl = createInterface({ input: process.stdin })
    for await (const line of rl) {
      rl.close()
      return line
    }
    return ''
  }
  const password = await readHidden('Password (min 12 characters): ')
  const again = await readHidden('Repeat password: ')
  if (password !== again) fail('Passwords do not match.')
  return password
}

const [emailArg, organizationName] = process.argv.slice(2)
if (!emailArg || !organizationName) {
  fail('Usage: pnpm create-admin <email> "<Organization name>"')
}

const email = emailSchema.safeParse(emailArg)
if (!email.success) fail(`Invalid email: ${email.error.issues[0]?.message}`)

const password = passwordSchema.safeParse(await readPassword())
if (!password.success) fail(password.error.issues[0]?.message ?? 'Invalid password')

const db = createPrismaClient(loadEnv().DATABASE_URL)
try {
  if (await db.user.findUnique({ where: { email: email.data } })) {
    fail(`A user with the email ${email.data} already exists.`)
  }
  const passwordHash = await hashPassword(password.data)
  const user = await db.$transaction(async (tx) => {
    const organization = await tx.organization.create({ data: { name: organizationName } })
    return tx.user.create({
      data: { organizationId: organization.id, email: email.data, passwordHash, role: 'ADMIN' },
    })
  })
  console.log(`Created ADMIN ${user.email} for "${organizationName}".`)
} finally {
  await db.$disconnect()
}
