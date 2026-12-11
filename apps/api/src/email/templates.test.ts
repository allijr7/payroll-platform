import { describe, expect, it } from 'vitest'
import { renderEmail, type EmailContext } from './templates.js'

const RUN = '0199a000-0000-7000-8000-0000000000f1'
const EMP = '0199a000-0000-7000-8000-0000000000e1'
const base: EmailContext = { kind: 'PAYSLIP_READY', period: '2026-10', runId: RUN, employeeId: EMP, recipientName: 'Wanjiru', organizationName: 'UrbanLink Logistics Ltd', baseUrl: 'https://payroll.example.com' }

describe('renderEmail: a payslip is ready', () => {
  const mail = renderEmail(base)

  it('has a clear subject made only of fixed words and the month', () => {
    expect(mail.subject).toBe('Your payslip for October 2026 is ready')
  })

  it('greets by name, says what happened, and gives a link to that payslip', () => {
    expect(mail.text).toContain('Hello Wanjiru,')
    expect(mail.text).toContain('Your payslip for October 2026 is ready.')
    expect(mail.text).toContain(`https://payroll.example.com/payslips/${RUN}/${EMP}`)
    expect(mail.html).toContain(`href="https://payroll.example.com/payslips/${RUN}/${EMP}"`)
  })

  it('says plainly that nothing private is attached, and why they must sign in', () => {
    expect(mail.text).toContain('not attached')
    expect(mail.html).toContain('not attached')
  })

  it('says who it is from and why they are getting it', () => {
    expect(mail.text).toContain('UrbanLink Logistics Ltd')
  })

  it('never contains an amount', () => {
    expect(`${mail.subject} ${mail.text} ${mail.html}`).not.toMatch(/KES|\d+,\d{3}|\d+\.\d{2}\b/)
  })
})

describe('renderEmail: a payroll run needs attention', () => {
  it('asks an approver to approve, linking to the run', () => {
    const mail = renderEmail({ ...base, kind: 'RUN_SUBMITTED', employeeId: null, recipientName: null })
    expect(mail.subject).toBe('Payroll for October 2026 is waiting for your approval')
    expect(mail.text).toContain('Hello,')
    expect(mail.text).toContain(`https://payroll.example.com/payroll-runs/${RUN}`)
    expect(mail.text).toContain('Sign in to open it.')
    expect(mail.text).not.toContain('not attached') // there is no payslip in this one
  })

  it('tells someone a run is ready to finalize, and that one was sent back', () => {
    expect(renderEmail({ ...base, kind: 'RUN_APPROVED', employeeId: null }).subject).toBe('Payroll for October 2026 is ready to finalize')
    expect(renderEmail({ ...base, kind: 'RUN_SENT_BACK', employeeId: null }).subject).toBe('Payroll for October 2026 was sent back')
  })
})

describe('renderEmail: safety', () => {
  it('cannot be made to run a script by a name or an organization name', () => {
    const mail = renderEmail({ ...base, recipientName: '<script>alert(1)</script>', organizationName: 'Evil "Ltd" <b>&</b>' })
    expect(mail.html).not.toContain('<script>')
    expect(mail.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(mail.html).toContain('Evil &quot;Ltd&quot; &lt;b&gt;&amp;&lt;/b&gt;')
  })

  it('puts nothing a person typed into the subject', () => {
    const mail = renderEmail({ ...base, recipientName: 'Bob\r\nBcc: attacker@evil.example', organizationName: 'X\r\nBcc: attacker@evil.example' })
    expect(mail.subject).toBe('Your payslip for October 2026 is ready')
    expect(mail.subject).not.toMatch(/[\r\n]/)
  })

  it('copes with a trailing slash on the web address', () => {
    expect(renderEmail({ ...base, baseUrl: 'https://payroll.example.com/' }).text).toContain(`https://payroll.example.com/payslips/${RUN}/${EMP}`)
    expect(renderEmail({ ...base, baseUrl: 'https://payroll.example.com///' }).text).not.toContain('com//payslips')
  })

  it('falls back to the list, plainly, if the details are missing', () => {
    const mail = renderEmail({ ...base, period: null })
    expect(mail.text).toContain('https://payroll.example.com/payslips')
    expect(mail.text).not.toContain(RUN)
  })
})