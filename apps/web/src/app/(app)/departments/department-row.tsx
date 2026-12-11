'use client'

import { useActionState, useEffect, useState } from 'react'
import { Badge, Button, Input, TableCell, TableRow } from '@payroll/ui'
import type { DepartmentDto } from '@payroll/contracts'
import { formatDate } from '../../../lib/format'
import { renameDepartmentAction, setDepartmentActiveAction } from './actions'

export function DepartmentRow({ department, canManage }: { department: DepartmentDto; canManage: boolean }) {
  const [editing, setEditing] = useState(false)
  const [renameState, renameAction, renaming] = useActionState(renameDepartmentAction, {})
  const [toggleState, toggleAction, toggling] = useActionState(setDepartmentActiveAction, {})

  // Close the rename box once a save has gone through
  useEffect(() => {
    if (renameState.ok) setEditing(false)
  }, [renameState.ok])

  const problem = renameState.fieldErrors?.name ?? renameState.error ?? toggleState.error

  return (
    <TableRow>
      <TableCell className="w-full">
        {editing ? (
          <form action={renameAction} className="flex flex-wrap items-center gap-2" noValidate>
            <input type="hidden" name="id" value={department.id} />
            <Input
              name="name"
              aria-label={`New name for ${department.name}`}
              defaultValue={renameState.values?.name ?? department.name}
              maxLength={120}
              className="h-9 max-w-64"
              autoFocus
            />
            <Button type="submit" size="sm" disabled={renaming}>{renaming ? 'Saving…' : 'Save'}</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          </form>
        ) : (
          <span className={department.isActive ? 'font-medium' : 'font-medium text-muted-foreground'}>{department.name}</span>
        )}
        {problem && <p className="mt-1 text-sm text-destructive" role="alert">{problem}</p>}
      </TableCell>
      <TableCell>
        <Badge variant={department.isActive ? 'success' : 'muted'}>{department.isActive ? 'Active' : 'Inactive'}</Badge>
      </TableCell>
      <TableCell className="whitespace-nowrap">{formatDate(department.createdAt.slice(0, 10))}</TableCell>
      {canManage && (
        <TableCell className="whitespace-nowrap text-right">
          <div className="flex justify-end gap-2">
            {!editing && (
              <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)}>Rename</Button>
            )}
            <form action={toggleAction}>
              <input type="hidden" name="id" value={department.id} />
              <input type="hidden" name="isActive" value={department.isActive ? 'false' : 'true'} />
              <Button type="submit" size="sm" variant={department.isActive ? 'ghost' : 'outline'} disabled={toggling}>
                {department.isActive ? 'Deactivate' : 'Reactivate'}
              </Button>
            </form>
          </div>
        </TableCell>
      )}
    </TableRow>
  )
}
