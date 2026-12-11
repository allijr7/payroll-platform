import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
vi.mock('server-only', () => ({}))
vi.mock('./api', () => ({ apiRequest }))

import { getUnreadCount } from './unread'

beforeEach(() => apiRequest.mockReset())

describe('getUnreadCount', () => {
  it('gives the number the API says', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: { unreadCount: 3 } })
    expect(await getUnreadCount()).toBe(3)
    expect(apiRequest).toHaveBeenCalledWith('/notifications/unread-count')
  })

  it('gives none, rather than breaking the page, when it cannot be worked out', async () => {
    apiRequest.mockResolvedValue({ ok: false, status: 0, error: { code: 'NETWORK', message: 'x' } })
    expect(await getUnreadCount()).toBe(0)
    apiRequest.mockResolvedValue({ ok: false, status: 500, error: { code: 'X', message: 'x' } })
    expect(await getUnreadCount()).toBe(0)
    apiRequest.mockResolvedValue({ ok: true, data: { unreadCount: 'lots' } })
    expect(await getUnreadCount()).toBe(0)
  })
})