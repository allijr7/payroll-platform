import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
const revalidatePath = vi.hoisted(() => vi.fn())
const redirect = vi.hoisted(() => vi.fn((path: string) => { throw new Error(`redirect:${path}`) })) // the real one also stops the action
vi.mock('../../../lib/api', () => ({ apiRequest }))
vi.mock('next/cache', () => ({ revalidatePath }))
vi.mock('next/navigation', () => ({ redirect }))

import { approveRunAction, calculateRunAction, cancelRunAction, finalizeRunAction, rejectRunAction, startRunAction, submitRunAction } from './actions'

const RUN = '0199a000-0000-7000-8000-000000000001'
const form = (fields: Record<string, string | null>) => {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) if (value !== null) data.set(key, value)
  return data
}

beforeEach(() => {
  apiRequest.mockReset()
  revalidatePath.mockReset()
  redirect.mockClear()
})

describe('startRunAction', () => {
  it('starts the run and takes you straight to it', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: { run: { id: RUN } } })
    await expect(startRunAction({}, form({ period: ' 2026-10 ' }))).rejects.toThrow(`redirect:/payroll-runs/${RUN}`)
    expect(apiRequest).toHaveBeenCalledWith('/payroll-runs', { method: 'POST', body: { period: '2026-10' } })
    expect(revalidatePath).toHaveBeenCalledWith('/payroll-runs')
  })

  it('checks the month before calling the API, and keeps what was typed', async () => {
    const missing = await startRunAction({}, form({ period: '' }))
    expect(missing.fieldErrors).toEqual({ period: 'Choose a month' })
    const bad = await startRunAction({}, form({ period: 'October' }))
    expect(bad.fieldErrors).toEqual({ period: 'Use the format YYYY-MM' })
    expect(bad.values).toEqual({ period: 'October' })
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('shows the API\'s reasons: a month that already has a run, or one that has not begun', async () => {
    apiRequest.mockResolvedValueOnce({ ok: false, status: 409, error: { code: 'CONFLICT', message: 'There is already a draft payroll run for 2026-10. Cancel it first if you need to start again.' } })
    expect((await startRunAction({}, form({ period: '2026-10' }))).error).toContain('There is already a draft payroll run')
    apiRequest.mockResolvedValueOnce({
      ok: false, status: 400,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: [{ path: 'period', message: 'Payroll for 2027-01 cannot be started before that month has begun' }] },
    })
    expect((await startRunAction({}, form({ period: '2027-01' }))).fieldErrors).toEqual({ period: 'Payroll for 2027-01 cannot be started before that month has begun' })
    expect(redirect).not.toHaveBeenCalled()
  })

  it('says you do not have permission when you do not', async () => {
    apiRequest.mockResolvedValue({ ok: false, status: 403, error: { code: 'FORBIDDEN', message: 'x' } })
    expect((await startRunAction({}, form({ period: '2026-10' }))).error).toBe('You do not have permission to do this.')
  })
})

describe.each([
  ['calculate', calculateRunAction, 'Calculated.'],
  ['submit', submitRunAction, 'Submitted for approval.'],
  ['approve', approveRunAction, 'Approved.'],
  ['finalize', finalizeRunAction, 'Finalized.'],
] as const)('%s', (name, action, message) => {
  it('passes the step on, refreshes the pages and says so', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    const state = await action({}, form({ id: RUN }))
    expect(apiRequest).toHaveBeenCalledWith(`/payroll-runs/${RUN}/${name}`, { method: 'POST' })
    expect(revalidatePath).toHaveBeenCalledWith(`/payroll-runs/${RUN}`)
    expect(revalidatePath).toHaveBeenCalledWith('/payroll-runs')
    expect(state).toMatchObject({ ok: expect.any(Number), message })
  })

  it('shows the API\'s refusal as it is', async () => {
    apiRequest.mockResolvedValue({ ok: false, status: 403, error: { code: 'FORBIDDEN', message: 'You prepared or submitted this payroll run, so someone else must approve it.' } })
    expect((await action({}, form({ id: RUN }))).error).toBe('You do not have permission to do this.')
    apiRequest.mockResolvedValue({ ok: false, status: 409, error: { code: 'CONFLICT', message: 'This payroll run is calculated, so it cannot be approved.' } })
    expect((await action({}, form({ id: RUN }))).error).toBe('This payroll run is calculated, so it cannot be approved.')
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('refuses a malformed id without calling the API', async () => {
    expect((await action({}, form({ id: 'nope' }))).error).toBe('This payroll run could not be found.')
    expect(apiRequest).not.toHaveBeenCalled()
  })
})

describe.each([
  ['reject', rejectRunAction, 'Sent back.'],
  ['cancel', cancelRunAction, 'Cancelled.'],
] as const)('%s', (name, action, message) => {
  it('sends the reason, trimmed, and refreshes the pages', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    const state = await action({}, form({ id: RUN, reason: '  Overtime looks wrong  ' }))
    expect(apiRequest).toHaveBeenCalledWith(`/payroll-runs/${RUN}/${name}`, { method: 'POST', body: { reason: 'Overtime looks wrong' } })
    expect(state.message).toBe(message)
    expect(revalidatePath).toHaveBeenCalledWith(`/payroll-runs/${RUN}`)
  })

  it('needs a real reason, and says so next to the box, keeping what was typed', async () => {
    expect((await action({}, form({ id: RUN, reason: '' }))).fieldErrors).toEqual({ reason: 'Give a reason of at least 3 characters' })
    const short = await action({}, form({ id: RUN, reason: ' ok ' }))
    expect(short.fieldErrors).toEqual({ reason: 'Give a reason of at least 3 characters' })
    expect(short.values).toEqual({ reason: ' ok ' })
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('refuses a malformed id', async () => {
    expect((await action({}, form({ id: 'nope', reason: 'Because' }))).error).toBe('This payroll run could not be found.')
  })
})