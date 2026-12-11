import { z } from 'zod'

export interface EmailConfig {
  smtp: { host: string; port: number; security: 'none' | 'starttls' | 'tls'; user?: string; password?: string }
  from: string
  baseUrl: string
  dailyLimit: number
  batchSize: number
  pollSeconds: number
  maxAttempts: number
}

const number = (fallback: number, min: number, max: number) =>
  z.preprocess((v) => (v === undefined || v === '' ? fallback : Number(v)), z.number().int().min(min).max(max))

const schema = z.object({
  SMTP_HOST: z.string().trim().min(1),
  SMTP_PORT: number(587, 1, 65535),
  SMTP_SECURITY: z.enum(['none', 'starttls', 'tls']).default('starttls'),
  SMTP_USER: z.string().trim().optional(),
  SMTP_PASSWORD: z.string().optional(),
  EMAIL_FROM: z.string().trim().min(3, 'EMAIL_FROM is needed, e.g. "Payroll <payroll@yourcompany.co.ke>"').regex(/^[^\r\n]*@[^\r\n]*$/, 'EMAIL_FROM must be an email address, e.g. "Payroll <payroll@yourcompany.co.ke>"'),
  WEB_BASE_URL: z.string().trim().refine((value) => {
    try { return ['http:', 'https:'].includes(new URL(value).protocol) } catch { return false }
  }, 'WEB_BASE_URL is needed and must start with http:// or https://, e.g. https://payroll.yourcompany.co.ke'),
  EMAIL_DAILY_LIMIT: number(300, 1, 1_000_000),
  EMAIL_BATCH_SIZE: number(20, 1, 100),
  EMAIL_POLL_SECONDS: number(10, 1, 3600),
  EMAIL_MAX_ATTEMPTS: number(6, 1, 10),
})

// Email is switched on by giving it an email server (SMTP_HOST). Without one it is simply off, and everything else
// carries on: emails still wait in the outbox, ready to be sent once it is switched on.
// If it IS switched on but something needed is missing or wrong, this says so plainly and stops, rather than
// starting up and quietly failing to send.
export function loadEmailConfig(env: Record<string, string | undefined>): EmailConfig | null {
  if (!env.SMTP_HOST?.trim()) return null

  const parsed = schema.safeParse(env)
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `  - ${issue.path.join('.') || 'settings'}: ${issue.message}`)
    throw new Error(`Email is switched on (SMTP_HOST is set) but its settings are not right:\n${problems.join('\n')}`)
  }
  const c = parsed.data
  const hasUser = !!c.SMTP_USER
  const hasPassword = !!c.SMTP_PASSWORD
  if (hasUser !== hasPassword) throw new Error('Email settings: SMTP_USER and SMTP_PASSWORD must be given together, or not at all.')
  if (hasUser && c.SMTP_SECURITY === 'none') {
    throw new Error('Email settings: refusing to send a login over an unencrypted connection. Set SMTP_SECURITY to starttls (port 587) or tls (port 465).')
  }
  return {
    smtp: { host: c.SMTP_HOST, port: c.SMTP_PORT, security: c.SMTP_SECURITY, ...(hasUser ? { user: c.SMTP_USER!, password: c.SMTP_PASSWORD! } : {}) },
    from: c.EMAIL_FROM,
    baseUrl: c.WEB_BASE_URL.replace(/\/+$/, ''),
    dailyLimit: c.EMAIL_DAILY_LIMIT,
    batchSize: c.EMAIL_BATCH_SIZE,
    pollSeconds: c.EMAIL_POLL_SECONDS,
    maxAttempts: c.EMAIL_MAX_ATTEMPTS,
  }
}