import { describe, expect, it } from 'vitest'
import { CONTRACT_TYPES, EMPLOYMENT_STATUSES, USER_ROLES } from '@payroll/contracts'
import { CONTRACT_TYPE_LABELS, formatDate, RANGE_STATUS_LABELS, RANGE_STATUS_VARIANTS, ROLE_DESCRIPTIONS, ROLE_LABELS, STATUS_LABELS, STATUS_VARIANTS } from './format'

describe('formatDate', () => {
  it('formats a calendar date without shifting the day', () => {
    expect(formatDate('2026-01-15')).toBe('15 Jan 2026')
    expect(formatDate('2026-12-31')).toBe('31 Dec 2026')
    expect(formatDate('2026-03-01')).toBe('1 Mar 2026')
  })
  it('spells every month the same way on every machine, September included', () => {
    const months = Array.from({ length: 12 }, (_, i) => formatDate(`2026-${String(i + 1).padStart(2, '0')}-05`))
    expect(months).toEqual([
      '5 Jan 2026', '5 Feb 2026', '5 Mar 2026', '5 Apr 2026', '5 May 2026', '5 Jun 2026',
      '5 Jul 2026', '5 Aug 2026', '5 Sep 2026', '5 Oct 2026', '5 Nov 2026', '5 Dec 2026',
    ])
  })
  it('copes with a full timestamp and leaves unrecognised text alone', () => {
    expect(formatDate('2026-10-08T12:04:39.695Z')).toBe('8 Oct 2026')
    expect(formatDate('2026-13-01')).toBe('2026-13-01')
    expect(formatDate('soon')).toBe('soon')
  })
  it('shows a dash for no date', () => {
    expect(formatDate(null)).toBe('—')
  })
})

describe('labels', () => {
  it('has a label for every role and every employment status', () => {
    for (const role of USER_ROLES) {
      expect(ROLE_LABELS[role]).toBeTruthy()
      expect(ROLE_DESCRIPTIONS[role]).toBeTruthy()
    }
    for (const status of EMPLOYMENT_STATUSES) {
      expect(STATUS_LABELS[status]).toBeTruthy()
      expect(STATUS_VARIANTS[status]).toBeTruthy()
    }
  })
})

describe('contract labels', () => {
  it('has a label for every contract type and every range status', () => {
    for (const type of CONTRACT_TYPES) expect(CONTRACT_TYPE_LABELS[type]).toBeTruthy()
    for (const status of ['ACTIVE', 'UPCOMING', 'ENDED'] as const) {
      expect(RANGE_STATUS_LABELS[status]).toBeTruthy()
      expect(RANGE_STATUS_VARIANTS[status]).toBeTruthy()
    }
  })
})