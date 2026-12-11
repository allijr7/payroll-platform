import { describe, expect, it } from 'vitest'
import { csvCell, tableToCsv, type CsvTable } from './csv'

const table = (rows: string[][], totals: string[] | null = null): CsvTable => ({
  columns: [{ header: 'Name', kind: 'text' }, { header: 'Amount', kind: 'money' }],
  rows,
  totals,
})

describe('csvCell: quoting', () => {
  it('leaves an ordinary cell alone', () => {
    expect(csvCell('Wanjiru Kamau', 'text')).toBe('Wanjiru Kamau')
    expect(csvCell('1500.00', 'money')).toBe('1500.00')
  })

  it('wraps a cell with a comma, a quote or a line break, and doubles the quotes inside', () => {
    expect(csvCell('Mwangi, Jr', 'text')).toBe('"Mwangi, Jr"')
    expect(csvCell('Ann "Annie" Lee', 'text')).toBe('"Ann ""Annie"" Lee"')
    expect(csvCell('two\nlines', 'text')).toBe('"two\nlines"')
    expect(csvCell('two\r\nlines', 'text')).toBe('"two\r\nlines"')
  })
})

describe('csvCell: spreadsheet formulas', () => {
  it.each(['=1+1', '+SUM(A1:A9)', '-2+3', '@SUM(1)', '=HYPERLINK("http://evil.example","Click")'])('defuses a text cell that starts like a formula: %s', (value) => {
    const cell = csvCell(value, 'text')
    expect(cell.replace(/^"/, '').startsWith("'")).toBe(true)
  })

  it('defuses a cell starting with a tab or a carriage return too', () => {
    expect(csvCell('\t=cmd', 'text').replace(/^"/, '').startsWith("'")).toBe(true)
    expect(csvCell('\r=cmd', 'text').replace(/^"/, '').startsWith("'")).toBe(true)
  })

  it('does not touch a name that merely contains those characters later on', () => {
    expect(csvCell('Anne-Marie', 'text')).toBe('Anne-Marie')
    expect(csvCell('O=K', 'text')).toBe('O=K')
    expect(csvCell('a+b@c', 'text')).toBe('a+b@c')
  })

  it('defuses and quotes together when both apply', () => {
    expect(csvCell('=1,2', 'text')).toBe('"\'=1,2"')
  })
})

describe('csvCell: money', () => {
  it('accepts plain amounts and a blank', () => {
    expect(csvCell('0.00', 'money')).toBe('0.00')
    expect(csvCell('9999999999.99', 'money')).toBe('9999999999.99')
    expect(csvCell('', 'money')).toBe('')
  })

  it.each(['-5.00', '12', '12.5', '1e5', '1,000.00', '=1+1', 'KES 5.00', ' 5.00'])('refuses %j in a money column, so a bug can never smuggle text in', (value) => {
    expect(() => csvCell(value, 'money')).toThrow('Not a valid amount')
  })
})

describe('tableToCsv', () => {
  it('writes a header, the rows and the totals, each line ending in \\r\\n', () => {
    const csv = tableToCsv(table([['Ann', '10.00'], ['Ben', '5.50']], ['TOTAL', '15.50']))
    expect(csv).toBe('Name,Amount\r\nAnn,10.00\r\nBen,5.50\r\nTOTAL,15.50\r\n')
  })

  it('writes just a header for an empty table', () => {
    expect(tableToCsv(table([]))).toBe('Name,Amount\r\n')
  })

  it('quotes and defuses inside a whole table', () => {
    expect(tableToCsv(table([['=evil()', '1.00'], ['Mwangi, Jr', '2.00']]))).toBe("Name,Amount\r\n'=evil(),1.00\r\n\"Mwangi, Jr\",2.00\r\n")
  })

  it('refuses a row with the wrong number of cells', () => {
    expect(() => tableToCsv(table([['only one']]))).toThrow('1 cells but the table has 2 columns')
  })
})