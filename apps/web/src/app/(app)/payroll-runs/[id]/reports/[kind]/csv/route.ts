import { proxyDownload, segment } from '../../../../../../../lib/download-route'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; kind: string }> }) {
  const { id, kind } = await params
  return proxyDownload(`/payroll-runs/${segment(id)}/reports/${segment(kind)}/csv`)
}