import { Router, type Request, type RequestHandler } from 'express'
import { z } from 'zod'
import { createContractSchema, updateContractSchema } from '@payroll/validation'
import { notFound } from '../errors/app-error.js'
import { requirePermission } from '../middleware/require-permission.js'
import { validateBody } from '../middleware/validate.js'
import type { ContractService } from './contracts.service.js'

// Mounted at /employees/:employeeId/contracts, so every route already knows which employee it is about
export function createContractsRouter({
  contracts,
  authenticate,
}: {
  contracts: ContractService
  authenticate: RequestHandler
}) {
  const router = Router({ mergeParams: true })
  const actor = (req: Request) => ({ userId: req.auth!.userId, organizationId: req.auth!.organizationId })
  const uuid = (value: unknown, what: string) => {
    const parsed = z.uuid().safeParse(value)
    if (!parsed.success) throw notFound(`${what} not found`)
    return parsed.data
  }

  router.get('/', authenticate, requirePermission('employee:read'), async (req, res) => {
    res.json({ contracts: await contracts.list(actor(req), uuid(req.params.employeeId, 'Employee')) })
  })

  router.post('/', authenticate, requirePermission('employee:write'), validateBody(createContractSchema), async (req, res) => {
    res.status(201).json({ contract: await contracts.create(actor(req), uuid(req.params.employeeId, 'Employee'), req.body, req.ip) })
  })

  router.patch('/:contractId', authenticate, requirePermission('employee:write'), validateBody(updateContractSchema), async (req, res) => {
    const employeeId = uuid(req.params.employeeId, 'Employee')
    const contractId = uuid(req.params.contractId, 'Contract')
    res.json({ contract: await contracts.update(actor(req), employeeId, contractId, req.body, req.ip) })
  })

  return router
}