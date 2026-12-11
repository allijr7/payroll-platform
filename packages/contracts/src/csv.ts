// Writing a CSV file. Two things matter more than they look:
//
// 1. Quoting. A name like  Mwangi, "Jr"  contains a comma and quotes, and must be written so that it reads back as
//    one cell. (RFC 4180: wrap the cell in quotes and double any quote inside it.)
//
// 2. Spreadsheet formulas. Excel and Sheets treat a cell that STARTS with = + - or @ as a formula, and will run it.
//    Someone who can type their own name into the system could otherwise put a formula there that runs on
//    whoever opens the file. So any TEXT cell starting that way gets a leading apostrophe, which spreadsheets
//    show as plain text. Money cells are checked to be plain amounts instead, so they are never touched.

export interface CsvColumn {
  header: string
  kind: 'text' | 'money'
}

export interface CsvTable {
  columns: CsvColumn[]
  rows: string[][]
  totals: string[] | null // an optional last row
}

const MONEY_CELL = /^\d{1,12}\.\d{2}$/
const FORMULA_START = /^[=+\-@\t\r]/

export function csvCell(value: string, kind: 'text' | 'money'): string {
  let cell = value
  if (kind === 'money') {
    // A blank is allowed (a month with no figures); anything else must be a plain amount
    if (cell !== '' && !MONEY_CELL.test(cell)) throw new Error(`Not a valid amount in a money column: "${cell}"`)
  } else if (FORMULA_START.test(cell)) {
    cell = `'${cell}`
  }
  return /[",\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell
}

// Lines end with \r\n, as the standard says, which every spreadsheet and importer accepts
export function tableToCsv(table: CsvTable): string {
  const width = table.columns.length
  const line = (cells: string[]) => {
    if (cells.length !== width) throw new Error(`A row has ${cells.length} cells but the table has ${width} columns`)
    return cells.map((cell, index) => csvCell(cell, table.columns[index]!.kind)).join(',')
  }
  const lines = [table.columns.map((column) => csvCell(column.header, 'text')).join(','), ...table.rows.map(line)]
  if (table.totals) lines.push(line(table.totals))
  return `${lines.join('\r\n')}\r\n`
}