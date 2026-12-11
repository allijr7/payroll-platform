import Link from 'next/link'
import { Button } from '@payroll/ui'

// Rendered inside the page (so the menu stays), instead of Next's notFound() screen
export function EmployeeNotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-20 text-center">
      <h1 className="text-xl font-semibold">Employee not found</h1>
      <p className="text-sm text-muted-foreground">
        We could not find this employee. They may have been removed, or the address may be wrong.
      </p>
      <Button asChild>
        <Link href="/employees">Back to employees</Link>
      </Button>
    </div>
  )
}
