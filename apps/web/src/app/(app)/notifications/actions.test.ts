import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
const revalidatePath = vi.hoisted(() => vi.fn())
const redirect = vi.hoisted(() => vi.fn((path: string) => { throw new Error(`redirect:${path}`) })) // the real one also stops the action
vi.mock('../../../lib/api', () => ({ apiRequest }))
vi.mock('next/cache', () => ({ revalidatePath }))
vi.mock('next/navigation', () => ({ redirect }))

import { markAllReadAction, openNotificationAction } from './actions'

const ID = '0199a000-0000-7000-8000-000000000001'
const form = (fields: Record<string, string>) => { const data = new FormData(); for (const [k, v] of Object.entries(fields)) data.set(k, v); return data }
const notification = (href: string) => ({ ok: true, data: { notification: { id: ID, kind: 'PAYSLIP_READY', title: 't', body: 'b', href, readAt: 'x', createdAt: 'y' } } })

beforeEach(() => { apiRequest.mockReset(); revalidatePath.mockReset(); redirect.mockClear() })

describe('openNotificationAction', () => {
  it('marks it read and takes you to what it is about', async () => {
    apiRequest.mockResolvedValue(notification('/payslips/r1/e1'))
    await expect(openNotificationAction(form({ id: ID }))).rejects.toThrow('redirect:/payslips/r1/e1')
    expect(apiRequest).toHaveBeenCalledWith(`/notifications/${ID}/read`, { method: 'POST' })
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })

  it('will not follow a link that leaves the app, even if the API sent one: it goes to the list instead', async () => {
    for (const bad of ['https://evil.example', '//evil.example', 'javascript:alert(1)']) {
      apiRequest.mockResolvedValue(notification(bad))
      await expect(openNotificationAction(form({ id: ID }))).rejects.toThrow('redirect:/notifications')
    }
  })

  it('goes back to the list with a message when it cannot be opened', async () => {
    apiRequest.mockResolvedValue({ ok: false, status: 404, error: { code: 'NOT_FOUND', message: 'Notification not found' } })
    await expect(openNotificationAction(form({ id: ID }))).rejects.toThrow('redirect:/notifications?problem=1')
  })

  it('refuses something that is not an id without asking the API', async () => {
    await expect(openNotificationAction(form({ id: '../../x' }))).rejects.toThrow('redirect:/notifications?problem=1')
    await expect(openNotificationAction(new FormData())).rejects.toThrow('redirect:/notifications?problem=1')
    expect(apiRequest).not.toHaveBeenCalled()
  })
})

describe('markAllReadAction', () => {
  it('marks them all read and comes back to the list', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: { marked: 2 } })
    await expect(markAllReadAction()).rejects.toThrow('redirect:/notifications')
    expect(apiRequest).toHaveBeenCalledWith('/notifications/read-all', { method: 'POST' })
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })

  it('comes back with a message when it fails', async () => {
    apiRequest.mockResolvedValue({ ok: false, status: 500, error: { code: 'X', message: 'x' } })
    await expect(markAllReadAction()).rejects.toThrow('redirect:/notifications?problem=1')
  })
})