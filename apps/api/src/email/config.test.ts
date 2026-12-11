import { describe, expect, it } from 'vitest'
import { loadEmailConfig } from './config.js'

const good = { SMTP_HOST: 'smtp-relay.brevo.com', SMTP_USER: 'me@example.com', SMTP_PASSWORD: 'secret-key', EMAIL_FROM: 'Payroll <payroll@example.co.ke>', WEB_BASE_URL: 'https://payroll.example.co.ke/' }

describe('loadEmailConfig', () => {
  it('is simply off when there is no email server: nothing else is affected', () => {
    expect(loadEmailConfig({})).toBeNull()
    expect(loadEmailConfig({ SMTP_HOST: '   ' })).toBeNull()
    expect(loadEmailConfig({ EMAIL_FROM: 'a@b.c' })).toBeNull()
  })

  it('reads a full set of settings, with sensible defaults', () => {
    expect(loadEmailConfig(good)).toEqual({
      smtp: { host: 'smtp-relay.brevo.com', port: 587, security: 'starttls', user: 'me@example.com', password: 'secret-key' },
      from: 'Payroll <payroll@example.co.ke>',
      baseUrl: 'https://payroll.example.co.ke',
      dailyLimit: 300, batchSize: 20, pollSeconds: 10, maxAttempts: 6,
    })
  })

  it('accepts a local mail catcher with no login and no encryption', () => {
    const config = loadEmailConfig({ SMTP_HOST: 'localhost', SMTP_PORT: '1025', SMTP_SECURITY: 'none', EMAIL_FROM: 'payroll@localhost.test', WEB_BASE_URL: 'http://localhost:3000' })
    expect(config?.smtp).toEqual({ host: 'localhost', port: 1025, security: 'none' })
  })

  it('reads the limits when they are given', () => {
    const config = loadEmailConfig({ ...good, EMAIL_DAILY_LIMIT: '100', EMAIL_BATCH_SIZE: '5', EMAIL_POLL_SECONDS: '30', EMAIL_MAX_ATTEMPTS: '3', SMTP_PORT: '465', SMTP_SECURITY: 'tls' })
    expect(config).toMatchObject({ dailyLimit: 100, batchSize: 5, pollSeconds: 30, maxAttempts: 3 })
    expect(config?.smtp).toMatchObject({ port: 465, security: 'tls' })
  })

  it('stops, listing every problem, if email is on but its settings are wrong', () => {
    expect(() => loadEmailConfig({ SMTP_HOST: 'smtp.example.com' })).toThrow(/EMAIL_FROM[\s\S]*WEB_BASE_URL/)
    expect(() => loadEmailConfig({ ...good, WEB_BASE_URL: 'payroll.example.co.ke' })).toThrow('WEB_BASE_URL')
    expect(() => loadEmailConfig({ ...good, WEB_BASE_URL: 'javascript:alert(1)' })).toThrow('WEB_BASE_URL')
    expect(() => loadEmailConfig({ ...good, EMAIL_FROM: 'not-an-address' })).toThrow('EMAIL_FROM')
    expect(() => loadEmailConfig({ ...good, SMTP_PORT: '99999' })).toThrow('SMTP_PORT')
    expect(() => loadEmailConfig({ ...good, SMTP_SECURITY: 'maybe' })).toThrow('SMTP_SECURITY')
    expect(() => loadEmailConfig({ ...good, EMAIL_BATCH_SIZE: '0' })).toThrow('EMAIL_BATCH_SIZE')
  })

  it('refuses a sender address that could add headers', () => {
    expect(() => loadEmailConfig({ ...good, EMAIL_FROM: 'a@b.c\r\nBcc: x@evil.example' })).toThrow('EMAIL_FROM')
  })

  it('needs the login and the password together', () => {
    expect(() => loadEmailConfig({ ...good, SMTP_PASSWORD: undefined })).toThrow('together')
    expect(() => loadEmailConfig({ ...good, SMTP_USER: undefined })).toThrow('together')
  })

  it('will not send a login over an unencrypted connection', () => {
    expect(() => loadEmailConfig({ ...good, SMTP_SECURITY: 'none' })).toThrow('unencrypted')
  })

  it('never puts the password in an error message', () => {
    try { loadEmailConfig({ ...good, SMTP_PORT: 'abc' }) } catch (error) { expect(String(error)).not.toContain('secret-key') }
  })
})