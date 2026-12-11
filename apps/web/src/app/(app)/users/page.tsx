import type { Metadata } from 'next'
import { can, USER_ROLES, type UserSummary } from '@payroll/contracts'
import { Alert, Card, CardContent, CardDescription, CardHeader, CardTitle, Table, TableBody, TableHead, TableHeader, TableRow } from '@payroll/ui'
import { apiRequest } from '../../../lib/api'
import { requireUser } from '../../../lib/auth'
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '../../../lib/format'
import { CreateUserForm } from './create-user-form'
import { UserRow } from './user-row'

export const metadata: Metadata = { title: 'Users' }

export default async function UsersPage() {
  const user = await requireUser()
  if (!can(user.role, 'user:read')) {
    return <Alert variant="error">You do not have permission to view users.</Alert>
  }
  const canManage = can(user.role, 'user:manage')

  const result = await apiRequest<{ users: UserSummary[] }>('/users')
  if (!result.ok) {
    return <Alert variant="error">{result.status === 0 ? 'The server cannot be reached right now.' : result.error.message}</Alert>
  }
  const { users } = result.data

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Users</h1>
        <p className="text-sm text-muted-foreground">Everyone who can sign in to your organization</p>
      </div>

      {canManage && <CreateUserForm />}

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent even:bg-transparent">
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Employee record</TableHead>
              <TableHead>Created</TableHead>
              {canManage && <TableHead className="text-right">Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((u) => (
              <UserRow key={u.id} user={u} isSelf={u.id === user.id} canManage={canManage} />
            ))}
          </TableBody>
        </Table>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">What each role can do</CardTitle>
          <CardDescription>The role decides what a user can open and change.</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="flex flex-col gap-3">
            {USER_ROLES.map((role) => (
              <div key={role} className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
                <dt className="w-40 shrink-0 text-sm font-medium">{ROLE_LABELS[role]}</dt>
                <dd className="text-sm text-muted-foreground">{ROLE_DESCRIPTIONS[role]}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </div>
  )
}