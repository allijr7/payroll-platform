'use client'

import Link from 'next/link'
import { useActionState, useEffect, useState } from 'react'
import { Badge, Button, Select, TableCell, TableRow } from '@payroll/ui'
import { USER_ROLES, type UserSummary } from '@payroll/contracts'
import { formatDate, ROLE_LABELS } from '../../../lib/format'
import { changeRoleAction, setUserActiveAction } from './actions'

interface Props {
  user: UserSummary
  isSelf: boolean // the signed-in administrator's own row
  canManage: boolean
}

export function UserRow({ user, isSelf, canManage }: Props) {
  const [editingRole, setEditingRole] = useState(false)
  const [roleState, roleAction, savingRole] = useActionState(changeRoleAction, {})
  const [activeState, activeAction, toggling] = useActionState(setUserActiveAction, {})

  // Close the role box once a save has gone through
  useEffect(() => {
    if (roleState.ok) setEditingRole(false)
  }, [roleState.ok])

  const problem = roleState.fieldErrors?.role ?? roleState.error ?? activeState.error

  return (
    <TableRow>
      <TableCell className="font-medium">
        {user.email}
        {isSelf && <span className="ml-2 text-xs font-normal text-muted-foreground">(you)</span>}
        {problem && <p className="mt-1 text-sm font-normal text-destructive" role="alert">{problem}</p>}
      </TableCell>

      <TableCell>
        {editingRole ? (
          <form action={roleAction} className="flex items-center gap-2" noValidate>
            <input type="hidden" name="id" value={user.id} />
            <Select name="role" defaultValue={user.role} aria-label={`New role for ${user.email}`} className="h-9 w-44">
              {USER_ROLES.map((role) => (
                <option key={role} value={role}>{ROLE_LABELS[role]}</option>
              ))}
            </Select>
            <Button type="submit" size="sm" disabled={savingRole}>{savingRole ? 'Saving…' : 'Save'}</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditingRole(false)}>Cancel</Button>
          </form>
        ) : (
          <Badge variant={user.role === 'ADMIN' ? 'default' : 'muted'}>{ROLE_LABELS[user.role]}</Badge>
        )}
      </TableCell>

      <TableCell>
        <Badge variant={user.isActive ? 'success' : 'muted'}>{user.isActive ? 'Active' : 'Inactive'}</Badge>
      </TableCell>

      <TableCell>
        {user.employee ? (
          <Link href={`/employees/${user.employee.id}`} className="font-mono text-xs text-primary hover:underline">
            {user.employee.employeeNumber}
          </Link>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>

      <TableCell className="whitespace-nowrap">{formatDate(user.createdAt.slice(0, 10))}</TableCell>

      {canManage && (
        <TableCell className="whitespace-nowrap text-right">
          {isSelf ? (
            <span className="text-xs text-muted-foreground">You cannot change your own account</span>
          ) : (
            <div className="flex justify-end gap-2">
              {!editingRole && (
                <Button type="button" size="sm" variant="outline" onClick={() => setEditingRole(true)}>Change role</Button>
              )}
              <form
                action={activeAction}
                onSubmit={(event) => {
                  if (user.isActive && !window.confirm(`Deactivate ${user.email}? They will be signed out straight away and cannot sign in until you reactivate them.`)) {
                    event.preventDefault()
                  }
                }}
              >
                <input type="hidden" name="id" value={user.id} />
                <input type="hidden" name="isActive" value={user.isActive ? 'false' : 'true'} />
                <Button type="submit" size="sm" variant={user.isActive ? 'ghost' : 'outline'} disabled={toggling}>
                  {user.isActive ? 'Deactivate' : 'Reactivate'}
                </Button>
              </form>
            </div>
          )}
        </TableCell>
      )}
    </TableRow>
  )
}