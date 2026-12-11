import { describe, expect, it } from 'vitest'
import { USER_ROLES } from './roles'
import { rolesToNotify, selectRunRecipients, type PotentialRecipient } from './notification-recipients'

const user = (id: string, role: PotentialRecipient['role'], isActive = true): PotentialRecipient => ({ id, role, isActive })
const everyone = [
  user('admin', 'ADMIN'), user('approver1', 'APPROVER'), user('approver2', 'APPROVER'), user('inactive', 'APPROVER', false),
  user('payroll', 'PAYROLL_OFFICER'), user('hr', 'HR_OFFICER'), user('ann', 'EMPLOYEE'),
]

describe('rolesToNotify', () => {
  it('asks the database only about roles that could be told: approvers and administrators for approving and finalizing', () => {
    expect(rolesToNotify('RUN_SUBMITTED')).toEqual(['ADMIN', 'APPROVER'])
    expect(rolesToNotify('RUN_APPROVED')).toEqual(['ADMIN', 'APPROVER'])
  })
  it('asks about every role for a run sent back, since it goes to whoever prepared it', () => {
    expect(rolesToNotify('RUN_SENT_BACK')).toEqual([...USER_ROLES])
  })
})

describe('a run submitted for approval', () => {
  it('goes to everyone who may approve, except those excluded', () => {
    expect(selectRunRecipients({ kind: 'RUN_SUBMITTED', excludeUserIds: ['payroll'] }, everyone)).toEqual(['admin', 'approver1', 'approver2'])
  })
  it('does not go to an administrator who prepared or submitted it themselves', () => {
    expect(selectRunRecipients({ kind: 'RUN_SUBMITTED', excludeUserIds: ['admin'] }, everyone)).toEqual(['approver1', 'approver2'])
  })
  it('never goes to HR, payroll officers or employees, who cannot approve', () => {
    const ids = selectRunRecipients({ kind: 'RUN_SUBMITTED', excludeUserIds: [] }, everyone)
    for (const never of ['hr', 'payroll', 'ann']) expect(ids).not.toContain(never)
  })
  it('never goes to someone whose login is switched off', () => {
    expect(selectRunRecipients({ kind: 'RUN_SUBMITTED', excludeUserIds: [] }, everyone)).not.toContain('inactive')
  })
  it('goes to nobody if nobody else may approve', () => {
    expect(selectRunRecipients({ kind: 'RUN_SUBMITTED', excludeUserIds: ['admin'] }, [user('admin', 'ADMIN'), user('payroll', 'PAYROLL_OFFICER')])).toEqual([])
  })
})

describe('a run approved and ready to finalize', () => {
  it('goes to the others who may finalize, but not the approver who just did it, nor whoever prepared or submitted it', () => {
    expect(selectRunRecipients({ kind: 'RUN_APPROVED', excludeUserIds: ['payroll', 'approver1'] }, everyone)).toEqual(['admin', 'approver2'])
  })
  it('goes to nobody if the approver who approved is the only one', () => {
    expect(selectRunRecipients({ kind: 'RUN_APPROVED', excludeUserIds: ['approver1'] }, [user('approver1', 'APPROVER'), user('payroll', 'PAYROLL_OFFICER')])).toEqual([])
  })
})

describe('a run sent back', () => {
  it('goes to whoever prepared and submitted it, and to no one else', () => {
    expect(selectRunRecipients({ kind: 'RUN_SENT_BACK', recipientUserIds: ['payroll', 'admin'] }, everyone)).toEqual(['admin', 'payroll'])
  })
  it('goes once to a person who both prepared and submitted it', () => {
    expect(selectRunRecipients({ kind: 'RUN_SENT_BACK', recipientUserIds: ['payroll', 'payroll'] }, everyone)).toEqual(['payroll'])
  })
  it('skips a login that is switched off, and ignores ids that are not users', () => {
    expect(selectRunRecipients({ kind: 'RUN_SENT_BACK', recipientUserIds: ['inactive', 'ghost', 'payroll'] }, everyone)).toEqual(['payroll'])
  })
})