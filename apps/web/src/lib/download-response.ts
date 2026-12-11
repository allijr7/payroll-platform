import type { DownloadResult } from './download'

// Only a plain attachment with a plain file name is passed on. Whatever the API sends is checked rather than
// trusted, so a bad header from upstream can never become a file name that does something unexpected.
const SAFE_DISPOSITION = /^attachment; filename="[A-Za-z0-9._-]{1,120}"$/
export const safeDisposition = (header: string | null): string => (header && SAFE_DISPOSITION.test(header) ? header : 'attachment')

// Only these kinds of file are ever passed on, whatever the API says it is
const ALLOWED_TYPES = ['application/pdf', 'text/csv']
const safeType = (contentType: string) => {
  const base = contentType.split(';')[0]!.trim().toLowerCase()
  return ALLOWED_TYPES.includes(base) ? contentType : 'application/octet-stream'
}

// What the browser gets: the file as a download that is never kept, or a short plain explanation of why not.
export function downloadResponse(result: DownloadResult): Response {
  if (result.ok) {
    return new Response(result.body, {
      status: 200,
      headers: {
        'Content-Type': safeType(result.contentType),
        'Content-Disposition': safeDisposition(result.contentDisposition),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  }
  const status = result.status === 0 ? 502 : result.status
  return new Response(result.message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
}