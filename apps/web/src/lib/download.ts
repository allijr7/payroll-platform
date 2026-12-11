import 'server-only'
import { API_URL } from './env'
import { getSessionToken } from './session'

export type DownloadResult =
  | { ok: true; body: ArrayBuffer; contentType: string; contentDisposition: string | null }
  | { ok: false; status: number; message: string }

// Fetches a file from the API on the person's behalf, adding their session token. This is why a download goes
// through the web app: the browser follows a plain link, and the token never has to be put in a page.
// status 0 means "could not reach it".
export async function apiDownload(path: string, query?: Record<string, string | undefined>): Promise<DownloadResult> {
  const token = await getSessionToken()
  const url = new URL(API_URL + path)
  for (const [key, value] of Object.entries(query ?? {})) if (value) url.searchParams.set(key, value)
  try {
    const response = await fetch(url, { headers: token ? { authorization: `Bearer ${token}` } : {}, cache: 'no-store' })
    if (response.ok) {
      return {
        ok: true,
        body: await response.arrayBuffer(),
        contentType: response.headers.get('content-type') ?? 'application/octet-stream',
        contentDisposition: response.headers.get('content-disposition'),
      }
    }
    const json = await response.json().catch(() => null)
    return { ok: false, status: response.status, message: json?.error?.message ?? 'The download failed.' }
  } catch {
    return { ok: false, status: 0, message: 'The server cannot be reached right now.' }
  }
}