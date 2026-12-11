import nodemailer from 'nodemailer'
import type { EmailConfig } from './config.js'
import type { EmailTransport, OutgoingEmail } from './process-batch.js'

// Sends through any ordinary email server (SMTP): Brevo, Mailgun, Amazon SES, your own, or a local catcher such as
// Mailpit while developing. Changing provider means changing settings, not code.
export function createSmtpTransport(smtp: EmailConfig['smtp']): EmailTransport & { verify(): Promise<void>; close(): void } {
  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.security === 'tls', // encrypted from the start (usually port 465)
    requireTLS: smtp.security === 'starttls', // start plain, then insist on upgrading to encrypted (usually port 587)
    ignoreTLS: smtp.security === 'none', // a local catcher only
    auth: smtp.user ? { user: smtp.user, pass: smtp.password } : undefined,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  })

  return {
    async send(message: OutgoingEmail) {
      const info = await transporter.sendMail({
        ...message,
        // Tells other mail systems this is automatic, so they do not reply to it or send out-of-office replies
        headers: { 'Auto-Submitted': 'auto-generated', 'X-Auto-Response-Suppress': 'All' },
      })
      // The server may accept the connection but refuse the recipient without raising an error.
      // Pass on what the server actually said (its response code), so that a temporary refusal is not mistaken for
      // a permanent one
      if (info.rejected.length > 0) {
        throw info.rejectedErrors?.[0] ?? Object.assign(new Error('The recipient address was refused by the email server'), { code: 'EENVELOPE' })
      }
      return { messageId: info.messageId ?? null }
    },
    verify: async () => { await transporter.verify() },
    close: () => transporter.close(),
  }
}