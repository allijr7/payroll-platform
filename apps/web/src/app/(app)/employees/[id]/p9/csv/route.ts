import { proxyDownload, segment } from '../../../../../../lib/download-route'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return proxyDownload(`/employees/${segment(id)}/p9/csv`, { year: new URL(request.url).searchParams.get('year') ?? undefined })
}