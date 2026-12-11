import { describe, expect, it } from 'vitest'
import { DEFAULT_MAX_ATTEMPTS, classifyEmailError, retryDelaySeconds } from './retry-policy.js'

describe('retryDelaySeconds', () => {
  it('waits longer each time: a minute, five minutes, half an hour, two hours, six hours', () => {
    expect([1, 2, 3, 4, 5].map(retryDelaySeconds)).toEqual([60, 300, 1800, 7200, 21600])
  })
  it('never waits longer than six hours, and treats nonsense as the first failure', () => {
    expect(retryDelaySeconds(6)).toBe(21600)
    expect(retryDelaySeconds(99)).toBe(21600)
    expect(retryDelaySeconds(0)).toBe(60)
    expect(retryDelaySeconds(-3)).toBe(60)
  })
  it('gives up after six attempts by default', () => {
    expect(DEFAULT_MAX_ATTEMPTS).toBe(6)
  })
})

describe('classifyEmailError', () => {
  const err = (props: Record<string, unknown>) => Object.assign(new Error(String(props.message ?? 'boom')), props)

  it('a refused address will never work: permanent', () => {
    expect(classifyEmailError(err({ code: 'EENVELOPE', message: 'No recipients defined' })).kind).toBe('permanent')
    expect(classifyEmailError(err({ responseCode: 550, response: '550 5.1.1 Mailbox unknown' })).kind).toBe('permanent')
    expect(classifyEmailError(err({ responseCode: 554 })).kind).toBe('permanent')
  })

  it('a refused recipient is judged by what the SERVER said, not by the library\'s word for it: "try later" is temporary, "no such user" is permanent', () => {
    // The mail library calls both of these EENVELOPE. Treating EENVELOPE as always-permanent would lose the email of
    // anyone whose server greylists (a very common, temporary refusal).
    expect(classifyEmailError(err({ code: 'EENVELOPE', responseCode: 451, response: '451 4.7.1 Try again later' })).kind).toBe('transient')
    expect(classifyEmailError(err({ code: 'EENVELOPE', responseCode: 450 })).kind).toBe('transient')
    expect(classifyEmailError(err({ code: 'EENVELOPE', responseCode: 550, response: '550 No such user' })).kind).toBe('permanent')
    expect(classifyEmailError(err({ code: 'EENVELOPE', responseCode: 553 })).kind).toBe('permanent')
  })

  it('a server that says "try later" or cannot be reached is temporary', () => {
    for (const props of [{ responseCode: 451 }, { responseCode: 421 }, { responseCode: 452 }, { code: 'ETIMEDOUT' }, { code: 'ECONNECTION' }, { code: 'ECONNREFUSED' }, { code: 'ENOTFOUND' }, { code: 'ESOCKET' }]) {
      expect(classifyEmailError(err(props)).kind, JSON.stringify(props)).toBe('transient')
    }
  })

  it('a rejected login is OUR settings being wrong: keep the email, and say how to fix it', () => {
    for (const props of [{ code: 'EAUTH' }, { responseCode: 535 }, { responseCode: 530 }]) {
      const result = classifyEmailError(err(props))
      expect(result.kind).toBe('transient')
      expect(result.reason).toContain('SMTP_USER and SMTP_PASSWORD')
    }
  })

  it('anything it does not recognise is treated as temporary, never as a reason to throw the email away', () => {
    expect(classifyEmailError(new Error('something odd')).kind).toBe('transient')
    expect(classifyEmailError('a string').kind).toBe('transient')
    expect(classifyEmailError(null).kind).toBe('transient')
    expect(classifyEmailError(undefined).reason).toBe('Unknown error')
  })

  it('keeps the reason short and on one line', () => {
    const long = 'x'.repeat(2000)
    const { reason } = classifyEmailError(err({ message: `${long}\nsecond line`, code: 'EWHATEVER' }))
    expect(reason.length).toBeLessThanOrEqual(300)
    expect(reason).not.toContain('\n')
  })
})