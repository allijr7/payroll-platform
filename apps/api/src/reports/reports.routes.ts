import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { AppError, notFound } from '../errors/app-error.js'
import { requirePermission } from '../middleware/require-permission.js'
import type { ReportsService } from './reports.service.js'

const actor = (req: Request) => ({ userId: req.auth!.userId, organizationId: req.auth!.organizationId, role: req.auth!.role })
const uuid = (value: unknown, what: string) => {
  const parsed = z.uuid().safeParse(value)
  if (!parsed.success) throw notFound(`${what} not found`)
  return parsed.data
}

// Files that contain people's pay must not be kept by a browser or a proxy, and must not be guessed at as some
// other kind of file. They are always offered as a download with a plain, safe name.
function sendFile(res: Response, contentType: string, fileName: string, body: string | Buffer) {
  res
    .status(200)
    .set({
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    .send(body)
}

// Mounted at /payslips. Anyone signed in may ask: the service decides whether a payslip is theirs to see.
export function createPayslipsRouter({ reports, authenticate }: { reports: ReportsService; authenticate: RequestHandler }) {
  const router = Router()

  router.get('/mine', authenticate, requirePermission('payslip:read-own'), async (req, res) => {
    res.json(await reports.myPayslips(actor(req)))
  })

  router.get('/:runId/:employeeId', authenticate, async (req, res) => {
    res.json({ payslip: await reports.payslip(actor(req), uuid(req.params.runId, 'Payslip'), uuid(req.params.employeeId, 'Payslip')) })
  })

  router.get('/:runId/:employeeId/pdf', authenticate, async (req, res) => {
    const { fileName, pdf } = await reports.payslipPdf(actor(req), uuid(req.params.runId, 'Payslip'), uuid(req.params.employeeId, 'Payslip'), req.ip)
    sendFile(res, 'application/pdf', fileName, pdf)
  })

  return router
}

const tableKindSchema = z.enum(['register', 'paye', 'nssf', 'shif', 'housing-levy'])
const parseKind = (value: unknown) => {
  const parsed = tableKindSchema.safeParse(value)
  if (!parsed.success) throw notFound('Report not found')
  return parsed.data
}

// Mounted at /payroll-runs/:runId/reports. Needs the permission to read reports; the schedules that carry KRA PINs and
// NSSF and SHA numbers are checked again for the permission to see those.
export function createRunReportsRouter({ reports, authenticate }: { reports: ReportsService; authenticate: RequestHandler }) {
  const router = Router({ mergeParams: true })
  const runId = (req: Request) => uuid(req.params.runId, 'Payroll run')

  router.get('/summary', authenticate, requirePermission('report:read'), async (req, res) => {
    res.json(await reports.summary(actor(req), runId(req)))
  })

  router.get('/:kind', authenticate, requirePermission('report:read'), async (req, res) => {
    res.json(await reports.table(actor(req), runId(req), parseKind(req.params.kind)))
  })

  router.get('/:kind/csv', authenticate, requirePermission('report:read'), async (req, res) => {
    const { fileName, csv } = await reports.csv(actor(req), runId(req), parseKind(req.params.kind), req.ip)
    sendFile(res, 'text/csv; charset=utf-8', fileName, csv)
  })

  return router
}

const yearSchema = z.object({
  year: z.string('Choose a year').regex(/^\d{4}$/, 'Use a four-digit year such as 2026').refine((y) => Number(y) >= 2000 && Number(y) <= 2100, 'Choose a year from 2000 to 2100'),
})
const parseYear = (query: unknown) => {
  const parsed = yearSchema.safeParse(query)
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request', parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })))
  }
  return parsed.data.year
}

// Mounted at /employees/:employeeId/p9
export function createP9Router({ reports, authenticate }: { reports: ReportsService; authenticate: RequestHandler }) {
  const router = Router({ mergeParams: true })
  const employeeId = (req: Request) => uuid(req.params.employeeId, 'Employee')

  router.get('/', authenticate, requirePermission('report:read'), async (req, res) => {
    res.json(await reports.p9(actor(req), employeeId(req), parseYear(req.query)))
  })

  router.get('/csv', authenticate, requirePermission('report:read'), async (req, res) => {
    const { fileName, csv } = await reports.p9Csv(actor(req), employeeId(req), parseYear(req.query), req.ip)
    sendFile(res, 'text/csv; charset=utf-8', fileName, csv)
  })

  return router
}