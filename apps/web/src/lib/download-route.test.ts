import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiDownload = vi.hoisted(() => vi.fn())
const redirect = vi.hoisted(() => vi.fn((path: string) => { throw new Error(`redirect:${path}`) }))
vi.mock('server-only', () => ({}))
vi.mock('./download', () => ({ apiDownload }))
vi.mock('next/navigation', () => ({ redirect }))

import { proxyDownload, segment } from './download-route'

beforeEach(() => { apiDownload.mockReset(); redirect.mockClear() })

describe('proxyDownload', () => {
  it('hands the browser the file the API returned', async () => {
    apiDownload.mockResolvedValue({ ok: true, body: new TextEncoder().encode('a,b\r\n').buffer, contentType: 'text/csv; charset=utf-8', contentDisposition: 'attachment; filename="x.csv"' })
    const res = await proxyDownload('/payroll-runs/r1/reports/register/csv')
    expect(apiDownload).toHaveBeenCalledWith('/payroll-runs/r1/reports/register/csv', undefined)
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('a,b\r\n')
  })

  it('passes the status of a refusal straight on', async () => {
    apiDownload.mockResolvedValue({ ok: false, status: 403, message: 'You do not have permission to see this report.' })
    const res = await proxyDownload('/x')
    expect(res.status).toBe(403)
    expect(redirect).not.toHaveBeenCalled()
  })

  it('sends someone whose session has ended to sign in again, rather than showing an error', async () => {
    apiDownload.mockResolvedValue({ ok: false, status: 401, message: 'x' })
    await expect(proxyDownload('/x')).rejects.toThrow('redirect:/session-expired')
  })

  it('passes a query on', async () => {
    apiDownload.mockResolvedValue({ ok: false, status: 400, message: 'bad year' })
    await proxyDownload('/employees/e1/p9/csv', { year: '2026' })
    expect(apiDownload).toHaveBeenCalledWith('/employees/e1/p9/csv', { year: '2026' })
  })
})

describe('segment', () => {
  it('can never add a slash or a way up the path', () => {
    expect(segment('abc-123')).toBe('abc-123')
    expect(segment('../../admin')).toBe('..%2F..%2Fadmin')
    expect(segment('a/b?c=d#e')).toBe('a%2Fb%3Fc%3Dd%23e')
  })
})