import type { Metadata } from 'next'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@payroll/ui'
import { requireUser } from '../../../lib/auth'
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '../../../lib/format'
import { ChangePasswordForm } from './change-password-form'

export const metadata: Metadata = { title: 'Account' }

// Open to every signed-in user, whatever their role
export default async function AccountPage() {
  const user = await requireUser()

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Your account</h1>
        <p className="text-sm text-muted-foreground">Your sign-in details</p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="flex flex-col gap-3">
            <div className="flex flex-col gap-0.5 sm:flex-row sm:justify-between sm:gap-4">
              <dt className="text-sm text-muted-foreground">Email</dt>
              <dd className="text-sm font-medium">{user.email}</dd>
            </div>
            <div className="flex flex-col gap-0.5 sm:flex-row sm:justify-between sm:gap-4">
              <dt className="text-sm text-muted-foreground">Role</dt>
              <dd className="text-sm font-medium sm:text-right">{ROLE_LABELS[user.role]}</dd>
            </div>
            <p className="text-sm text-muted-foreground">{ROLE_DESCRIPTIONS[user.role]}</p>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Change password</CardTitle>
          <CardDescription>
            Choose a new password. This signs you out of every other device, but not this one.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ChangePasswordForm />
        </CardContent>
      </Card>
    </div>
  )
}