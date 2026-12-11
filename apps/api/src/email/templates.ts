import type { NotificationKind } from '@payroll/contracts'
import { describeNotification } from '../notifications/describe.js'

export interface EmailContext {
  kind: NotificationKind
  period: string | null
  runId: string | null
  employeeId: string | null
  recipientName: string | null // a first name, if we know one
  organizationName: string
  baseUrl: string // where the web app lives, e.g. https://payroll.example.com
}

export interface RenderedEmail {
  subject: string
  text: string
  html: string
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

// The email for one notification. It says what happened and gives a LINK: nothing in it is private. No amount, no
// attachment, and nothing about anyone but the person it is for. To see anything they have to sign in.
// The subject is made only from fixed words and a month name, so nothing a person typed can reach a header.
export function renderEmail(ctx: EmailContext): RenderedEmail {
  const { title, body, href } = describeNotification(ctx)
  const link = `${ctx.baseUrl.replace(/\/+$/, '')}${href}`
  const greeting = ctx.recipientName ? `Hello ${ctx.recipientName},` : 'Hello,'
  const security =
    ctx.kind === 'PAYSLIP_READY'
      ? 'For your security your payslip is not attached to this email. Sign in to view and download it.'
      : 'Sign in to open it.'
  const footer = `You are receiving this because you have an account on the payroll system at ${ctx.organizationName}.`

  const text = [greeting, '', `${title}.`, '', body, '', `Open it here: ${link}`, '', security, '', '--', footer, ''].join('\n')

  const html = `<!doctype html>
<html lang="en"><body style="margin:0;padding:24px;background:#f5f6f8;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px;padding:24px">
<tr><td>
<p style="margin:0 0 16px">${escapeHtml(greeting)}</p>
<h1 style="margin:0 0 12px;font-size:20px">${escapeHtml(title)}</h1>
<p style="margin:0 0 20px;line-height:1.5">${escapeHtml(body)}</p>
<p style="margin:0 0 20px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px">Open it</a></p>
<p style="margin:0 0 6px;font-size:13px;color:#4b5563">Or copy this address into your browser:<br>${escapeHtml(link)}</p>
<p style="margin:16px 0 0;font-size:13px;color:#4b5563">${escapeHtml(security)}</p>
<hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0">
<p style="margin:0;font-size:12px;color:#6b7280">${escapeHtml(footer)}</p>
</td></tr></table></td></tr></table>
</body></html>
`
  return { subject: title, text, html }
}