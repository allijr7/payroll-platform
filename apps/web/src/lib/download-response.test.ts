import { describe, expect, it } from 'vitest'
import { downloadResponse, safeDisposition } from './download-response'

const file = (overrides: Partial<Extract<Parameters<typeof downloadResponse>[0], { ok: true }>> = {}) =>
  ({ ok: true as const, body: new TextEncoder().encode('%PDF-1.3 test').buffer as ArrayBuffer, contentType: 'application/pdf', contentDisposition: 'attachment; filename="payslip-EMP-001-2026-10.pdf"', ...overrides })

describe('downloadResponse: a file', () => {
  it('passes the file on as a download that is never kept', async () => {
    const res = downloadResponse(file())
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/pdf')
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="payslip-EMP-001-2026-10.pdf"')
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(await res.text()).toBe('%PDF-1.3 test')
  })

  it('keeps a CSV a CSV, with its character set', () => {
    const res = downloadResponse(file({ contentType: 'text/csv; charset=utf-8', contentDisposition: 'attachment; filename="payroll-register-2026-10.csv"' }))
    expect(res.headers.get('content-type')).toBe('text/csv; charset=utf-8')
  })

  it('will not pass on any other kind of file, whatever the API claims it is', () => {
    for (const type of ['text/html', 'application/javascript', 'image/svg+xml', 'application/x-sh']) {
      expect(downloadResponse(file({ contentType: type })).headers.get('content-type')).toBe('application/octet-stream')
    }
  })

  it('will not pass on a file name that is not plain', () => {
    for (const header of [null, 'inline', 'attachment; filename="../../etc/passwd"', 'attachment; filename="a b.pdf"', 'attachment; filename="x.pdf"; filename*=UTF-8\'\'evil.html', 'attachment; filename="a"\r\nSet-Cookie: x=1']) {
      expect(safeDisposition(header)).toBe('attachment')
    }
    expect(safeDisposition('attachment; filename="p9-EMP-001-2026.csv"')).toBe('attachment; filename="p9-EMP-001-2026.csv"')
  })
})

describe('downloadResponse: when the API said no', () => {
  it('passes on the status with a short plain explanation, never kept', async () => {
    for (const status of [403, 404, 409]) {
      const res = downloadResponse({ ok: false, status, message: 'You do not have permission to see this report.' })
      expect(res.status).toBe(status)
      expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8')
      expect(res.headers.get('cache-control')).toBe('no-store')
      expect(await res.text()).toBe('You do not have permission to see this report.')
    }
  })

  it('says the server could not be reached as a 502', async () => {
    const res = downloadResponse({ ok: false, status: 0, message: 'The server cannot be reached right now.' })
    expect(res.status).toBe(502)
  })
})