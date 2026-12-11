import bcrypt from 'bcryptjs'

// Work factor: each +1 doubles the time. 12 is a sensible default for 2026 hardware (OWASP: at least 10).
const COST = 12

// A real hash of a throwaway string. Checking a password against it when the email is unknown
// makes "unknown email" take as long as "wrong password", so response time reveals nothing.
const DUMMY_HASH = '$2b$12$YVU2uvn3a.I44o9lo2jxY.9.FWJDisb6Q5aRgLU2DMy5utJ3cZshK'

export const hashPassword = (plain: string) => bcrypt.hash(plain, COST)

export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash)

export async function spendTimeLikeAPasswordCheck(plain: string) {
  await bcrypt.compare(plain, DUMMY_HASH)
}
