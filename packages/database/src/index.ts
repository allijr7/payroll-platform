import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from './generated/client.js'

export * from './generated/client.js'

// The package never reads process.env: the caller passes in the validated connection string.
export function createPrismaClient(connectionString: string) {
  const adapter = new PrismaPg({ connectionString })
  return new PrismaClient({ adapter })
}

export type Db = ReturnType<typeof createPrismaClient>
