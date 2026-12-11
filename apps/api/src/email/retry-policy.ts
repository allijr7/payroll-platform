// When an email cannot be sent, is it worth trying again, and when? A server that is busy or unreachable will
// probably work later; an address that does not exist never will. Telling the two apart stops us hammering a dead
// address, and stops a temporary hiccup from losing someone's payslip email.

export const DEFAULT_MAX_ATTEMPTS = 6

// Waits after the 1st, 2nd, 3rd... failed attempt: a minute, five minutes, half an hour, two hours, six hours
export const RETRY_DELAYS_SECONDS = [60, 300, 1800, 7200, 21600] as const

// How long to wait before trying again after attempt number `attempt` (1 = the first) has failed
export function retryDelaySeconds(attempt: number): number {
  const index = Math.min(Math.max(attempt, 1), RETRY_DELAYS_SECONDS.length) - 1
  return RETRY_DELAYS_SECONDS[index]!
}

export interface EmailFailure {
  kind: 'permanent' | 'transient'
  reason: string // short, safe to show to an administrator
}

const NETWORK_CODES = new Set(['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EDNS', 'EPIPE', 'EAI_AGAIN'])

// Works out what kind of failure this was, from what the mail library reports
export function classifyEmailError(error: unknown): EmailFailure {
  const e = (error ?? {}) as { code?: unknown; responseCode?: unknown; message?: unknown; response?: unknown }
  const code = typeof e.code === 'string' ? e.code : ''
  const responseCode = typeof e.responseCode === 'number' ? e.responseCode : null
  const detail = (typeof e.response === 'string' && e.response) || (typeof e.message === 'string' && e.message) || 'Unknown error'
  const safe = detail.split('\n')[0]!.slice(0, 300)

  // A rejected login is OUR mistake (wrong settings), not the recipient's: keep trying, so that once it is fixed
  // nobody's email has been thrown away
  if (code === 'EAUTH' || responseCode === 535 || responseCode === 534 || responseCode === 530) {
    return { kind: 'transient', reason: `The email server rejected our login: check SMTP_USER and SMTP_PASSWORD. (${safe})` }
  }
  // What the email server SAID decides, before anything else. A refused recipient is reported by the mail library as
  // EENVELOPE whether the server said "no such user" (550: never) or "try again later" (451: greylisting, a very
  // common and temporary refusal). Only the server's own code tells those two apart.
  if (responseCode !== null && responseCode >= 500 && responseCode <= 599) return { kind: 'permanent', reason: `The email server refused it permanently (${responseCode}). ${safe}` }
  if (responseCode !== null && responseCode >= 400 && responseCode <= 499) return { kind: 'transient', reason: `The email server asked us to try again later (${responseCode}). ${safe}` }
  // A refused address with no code from the server to go on: assume it is wrong
  if (code === 'EENVELOPE') return { kind: 'permanent', reason: `The recipient address was refused. (${safe})` }
  if (NETWORK_CODES.has(code)) return { kind: 'transient', reason: `Could not reach the email server (${code}). ${safe}` }
  return { kind: 'transient', reason: safe }
}