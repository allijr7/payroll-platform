import { proxyDownload, segment } from '../../../../../../lib/download-route'

export async function GET(_request: Request, { params }: { params: Promise<{ runId: string; employeeId: string }> }) {
  const { runId, employeeId } = await params
  return proxyDownload(`/payslips/${segment(runId)}/${segment(employeeId)}/pdf`)
}