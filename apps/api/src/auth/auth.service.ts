import type { AuthUser, LoginResponse } from '@payroll/contracts'
import type { ChangePasswordInput } from '@payroll/validation'
import { AppError, unauthorized } from '../errors/app-error.js'
import { hashPassword, spendTimeLikeAPasswordCheck, verifyPassword } from './password.js'
import type { AuditRepository } from '../audit/audit.repository.js'
import type { UserRecord, UserRepository } from './auth.repository.js'
import type { TokenService } from './tokens.js'

export const toAuthUser = (user: UserRecord): AuthUser => ({
  id: user.id,
  email: user.email,
  role: user.role,
  organizationId: user.organizationId,
})

export function createAuthService({
  users,
  tokens,
  audit,
}: {
  users: UserRepository
  tokens: TokenService
  audit: AuditRepository
}) {
  // Login events are best effort: a logging hiccup must not block a login, and writing
  // them in the background keeps "known email" and "unknown email" equally fast.
  const logLogin = (user: UserRecord, action: 'auth.login_succeeded' | 'auth.login_failed', ip?: string | null, reason?: string) => {
    void audit
      .record({
        organizationId: user.organizationId,
        actorUserId: user.id,
        action,
        entityType: 'User',
        entityId: user.id,
        ...(reason && { metadata: { reason } }),
        ipAddress: ip ?? null,
      })
      .catch((error) => console.error('Could not write login audit entry:', error))
  }

  return {
    async login(email: string, password: string, ip?: string | null): Promise<LoginResponse> {
      const user = await users.findByEmail(email)

      let passwordOk = false
      if (user) {
        passwordOk = await verifyPassword(password, user.passwordHash)
      } else {
        await spendTimeLikeAPasswordCheck(password)
      }

      // One message for every failure, so the API never confirms which emails exist
      if (!user || !passwordOk || !user.isActive) {
        // Unknown emails belong to no organization, so only known users can be attributed
        if (user) logLogin(user, 'auth.login_failed', ip, passwordOk ? 'inactive' : 'bad_password')
        throw unauthorized('Invalid email or password')
      }

      const accessToken = await tokens.sign({
        userId: user.id,
        organizationId: user.organizationId,
        role: user.role,
      })

      logLogin(user, 'auth.login_succeeded', ip)

      return {
        accessToken,
        tokenType: 'Bearer',
        expiresInSeconds: tokens.expiresInSeconds,
        user: toAuthUser(user),
      }
    },

    // Returns a fresh login, because the change ends the one the user is currently using
    async changePassword(userId: string, input: ChangePasswordInput, ip?: string | null): Promise<LoginResponse> {
      const user = await users.findById(userId)
      if (!user || !user.isActive) throw unauthorized()

      // Reported as a field problem (400), not 401: the user IS logged in, they just typed it wrong
      if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request', [
          { path: 'currentPassword', message: 'Current password is incorrect' },
        ])
      }

      await users.changePasswordWithAudit(user.id, await hashPassword(input.newPassword), () => [
        {
          organizationId: user.organizationId,
          actorUserId: user.id,
          action: 'auth.password_changed',
          entityType: 'User',
          entityId: user.id,
          ipAddress: ip ?? null,
        },
      ])

      const accessToken = await tokens.sign({ userId: user.id, organizationId: user.organizationId, role: user.role })
      return { accessToken, tokenType: 'Bearer', expiresInSeconds: tokens.expiresInSeconds, user: toAuthUser(user) }
    },
  }
}

export type AuthService = ReturnType<typeof createAuthService>
