import 'server-only'
import { redirect } from 'next/navigation'
import { apiDownload } from './download'
import { downloadResponse } from './download-response'

// What every download route does: fetch the file from the API as the signed-in person and hand it to the browser.
// If their session has ended they are sent to sign in again, not shown a blank error.
export async function proxyDownload(path: string, query?: Record<string, string | undefined>): Promise<Response> {
  const result = await apiDownload(path, query)
  if (!result.ok && result.status === 401) redirect('/session-expired')
  return downloadResponse(result)
}

// Values from the address go into the API path, so they are encoded: a value can never add a "/" or "../"
export const segment = (value: string) => encodeURIComponent(value)