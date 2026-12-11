import Link from 'next/link'
import type { ReportTable } from '@payroll/contracts'
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from '@payroll/ui'
import { ReportTableView } from '../../../../components/report-table'

interface Props {
  employeeId: string
  employeeName: string
  year: string
  yearWasValid: boolean
  table: ReportTable | null
  error: string | null
}

// One employee's tax year, month by month, from the finalized runs there are. A month with no finalized run is blank.
export function P9Card({ employeeId, employeeName, year, yearWasValid, table, error }: Props) {
  const here = `/employees/${employeeId}`
  const y = Number(year)
  return (
    <Card id="p9" className="md:col-span-2">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base">P9 tax deduction card: {year}</CardTitle>
            <CardDescription>The pay and tax for {employeeName}, month by month, from finalized payroll.</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm"><Link href={`${here}?year=${y - 1}#p9`}>← {y - 1}</Link></Button>
            <form method="get" action={`${here}#p9`} className="flex items-center gap-2">
              <Input name="year" inputMode="numeric" maxLength={4} defaultValue={year} aria-label="Year" className="h-9 w-24" />
              <Button type="submit" size="sm">Show</Button>
            </form>
            <Button asChild variant="outline" size="sm"><Link href={`${here}?year=${y + 1}#p9`}>{y + 1} →</Link></Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!yearWasValid && <Alert variant="error">That is not a year the P9 can show, so {year} is shown instead.</Alert>}
        {error && <Alert variant="error">{error}</Alert>}
        {table && (
          <>
            <ReportTableView table={table} />
            <div>
              {/* A plain link, not Link: this is a file, and the browser should simply download it */}
              <Button asChild variant="outline" size="sm"><a href={`${here}/p9/csv?year=${year}`}>Download CSV</a></Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}