import type { RequestHandler } from 'express'
import { unauthorized } from '../errors/app-error.js'
import type { UserRepository } from '../auth/auth.repository.js'
import type { TokenService } from '../auth/tokens.js'

// Protects a route: needs "Authorization: Bearer <token>" and an active user.
// The role is read from the database on every request, so a role change or a
// deactivation takes effect immediately instead of when the token expires.
export function createAuthenticate({
  tokens,
  users,
}: {
  tokens: TokenService
  users: UserRepository
}): RequestHandler {
  return async (req, _res, next) => {
    const header = req.header('authorization')
    if (!header?.startsWith('Bearer ')) throw unauthorized()

    const claims = await tokens.verify(header.slice('Bearer '.length).trim())
    const user = await users.findById(claims.userId)
    if (!user || !user.isActive) throw unauthorized()
    
    // Changing the password ends every login that started before the change
    if (user.passwordChangedAt && claims.issuedAt < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
      throw unauthorized()
    }

    req.auth = {
      userId: user.id,
      organizationId: user.organizationId,
      email: user.email,
      role: user.role,
    }
    next()
  }
}
