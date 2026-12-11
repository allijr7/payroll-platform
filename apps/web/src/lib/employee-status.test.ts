import { describe, expect, it } from 'vitest'
import { EMPLOYMENT_STATUSES } from '@payroll/contracts'
import { availableTransitions, statusChangeBody } from './employee-status'

describe('availableTransitions', () => {
  it('lets an active employee go on leave or be terminated', () => {
    expect(availableTransitions('ACTIVE').map((t) => t.to)).toEqual(['ON_LEAVE', 'TERMINATED'])
  })

  it('lets someone on leave come back or be terminated', () => {
    expect(availableTransitions('ON_LEAVE').map((t) => t.to)).toEqual(['ACTIVE', 'TERMINATED'])
  })

  it('only lets a terminated employee be reinstated', () => {
    expect(availableTransitions('TERMINATED')).toEqual([{ to: 'ACTIVE', label: 'Reinstate' }])
  })

  it('never offers the status someone already has', () => {
    for (const status of EMPLOYMENT_STATUSES) {
      expect(availableTransitions(status).map((t) => t.to)).not.toContain(status)
    }
  })

  it('asks for a date only when terminating', () => {
    for (const status of EMPLOYMENT_STATUSES) {
      for (const transition of availableTransitions(status)) {
        expect(Boolean(transition.needsDate)).toBe(transition.to === 'TERMINATED')
      }
    }
  })
})

describe('statusChangeBody', () => {
  it('sends the date with a termination', () => {
    expect(statusChangeBody('TERMINATED', '2026-09-30')).toEqual({ status: 'TERMINATED', terminationDate: '2026-09-30' })
  })

  it('clears the date for every other status, which is what reinstating needs', () => {
    expect(statusChangeBody('ACTIVE', '')).toEqual({ status: 'ACTIVE', terminationDate: null })
    expect(statusChangeBody('ON_LEAVE', '')).toEqual({ status: 'ON_LEAVE', terminationDate: null })
  })

  it('ignores a stray date for a non-termination', () => {
    expect(statusChangeBody('ON_LEAVE', '2026-09-30')).toEqual({ status: 'ON_LEAVE', terminationDate: null })
  })
})
