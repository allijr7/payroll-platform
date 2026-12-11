import 'server-only'
import type { ApiErrorBody } from '@payroll/contracts'
import { API_URL } from './env'
import { getSessionToken } from './session'

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: ApiErrorBody['error'] }

interface Options {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  query?: Record<string, string | undefined>
}

// Calls the Express API from the server, adding the session token. status 0 means "could not reach it".
export async function apiRequest<T>(path: string, { method = 'GET', body, query }: Options = {}): Promise<ApiResult<T>> {
  const token = await getSessionToken()
  const url = new URL(API_URL + path)
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value) url.searchParams.set(key, value)
  }

  try {
    const response = await fetch(url, {
      method,
      headers: {
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...(token && { authorization: `Bearer ${token}` }),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    })
    const json = await response.json().catch(() => null)
    if (response.ok) return { ok: true, data: json as T }
    return { ok: false, status: response.status, error: json?.error ?? { code: 'UNKNOWN', message: 'The request failed' } }
  } catch {
    return { ok: false, status: 0, error: { code: 'UNREACHABLE', message: 'Could not reach the server' } }
  }
}
