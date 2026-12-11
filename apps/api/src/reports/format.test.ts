import { describe, expect, it } from 'vitest'
import { kes, monthLabel, nairobiDate, pdfSafe } from './format.js'

describe('monthLabel', () => {
  it('writes the month out in full', () => {
    expect(monthLabel('2026-10')).toBe('October 2026')
    expect(monthLabel('2026-09')).toBe('September 2026')
    expect(monthLabel('2027-01')).toBe('January 2027')
  })
})

describe('kes', () => {
  it.each([
    ['0.00', 'KES 0.00'],
    ['5.5', 'KES 5.50'],
    ['999.99', 'KES 999.99'],
    ['1000.00', 'KES 1,000.00'],
    ['85000.50', 'KES 85,000.50'],
    ['9999999999.99', 'KES 9,999,999,999.99'],
  ])('%s -> %s', (amount, text) => {
    expect(kes(amount)).toBe(text)
  })
})

describe('pdfSafe', () => {
  it('leaves plain text alone', () => {
    expect(pdfSafe('Wanjiru Kamau, EMP-001 (Driver) #7')).toBe('Wanjiru Kamau, EMP-001 (Driver) #7')
  })
  it('writes accented letters as the nearest plain ones, rather than a blank or the wrong character', () => {
    expect(pdfSafe('Mūriŭ Ñandi')).toBe('Muriu Nandi')
    expect(pdfSafe('Café Zoë')).toBe('Cafe Zoe')
  })
  it('replaces what it cannot draw with a question mark, and never lets a control character through', () => {
    expect(pdfSafe('Li 李')).toBe('Li ?')
    expect(pdfSafe('a\u0000b\nc')).toBe('a?b?c')
  })
})

describe('nairobiDate', () => {
  it('gives the date it was in Nairobi, three hours ahead of UTC', () => {
    expect(nairobiDate('2026-11-02T07:00:00.000Z')).toBe('2 Nov 2026')
    expect(nairobiDate('2026-10-31T21:30:00.000Z')).toBe('1 Nov 2026')
    expect(nairobiDate('2026-12-31T20:59:00.000Z')).toBe('31 Dec 2026')
  })
})