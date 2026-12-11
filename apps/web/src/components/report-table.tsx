import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@payroll/ui'
import type { ReportTable } from '@payroll/contracts'
import { formatKes } from '../lib/money'

// Money without the "KES" in every cell: the column heading and the page say it is shillings
const amount = (value: string) => (value === '' ? '' : formatKes(value).replace('KES ', ''))

// Any report, as a table. The same table of cells is what the CSV is written from, so what is shown is what is downloaded.
export function ReportTableView({ table }: { table: ReportTable }) {
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            {table.columns.map((column) => (
              <TableHead key={column.header} className={column.kind === 'money' ? 'text-right' : ''}>{column.header}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {table.rows.map((row, r) => (
            <TableRow key={r}>
              {row.map((cell, c) => (
                <TableCell key={c} className={table.columns[c]!.kind === 'money' ? 'text-right tabular-nums' : ''}>
                  {table.columns[c]!.kind === 'money' ? amount(cell) : cell}
                </TableCell>
              ))}
            </TableRow>
          ))}
          {table.totals && (
            <TableRow className="bg-muted/40 font-semibold">
              {table.totals.map((cell, c) => (
                <TableCell key={c} className={table.columns[c]!.kind === 'money' ? 'text-right tabular-nums' : ''}>
                  {table.columns[c]!.kind === 'money' ? amount(cell) : cell}
                </TableCell>
              ))}
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  )
}