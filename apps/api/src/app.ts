import express from 'express'
import { createAuthRouter } from './auth/auth.routes.js'
import type { AuthService } from './auth/auth.service.js'
import { createAuthenticate } from './middleware/authenticate.js'
import { errorHandler, notFoundHandler } from './middleware/error-handler.js'
import { createUsersRouter } from './users/users.routes.js'
import type { UserService } from './users/users.service.js'
import { createAuditRouter } from './audit/audit.routes.js'
import type { AuditRepository } from './audit/audit.repository.js'
import { createOrganizationRouter } from './organization/organization.routes.js'
import type { OrganizationService } from './organization/organization.service.js'
import { createDepartmentsRouter } from './departments/departments.routes.js'
import type { DepartmentService } from './departments/departments.service.js'
import { createEmployeesRouter } from './employees/employees.routes.js'
import type { EmployeeService } from './employees/employees.service.js'
import { createContractsRouter } from './contracts/contracts.routes.js'
import type { ContractService } from './contracts/contracts.service.js'
import { createPayItemsRouter } from './pay-items/pay-items.routes.js'
import type { PayItemService } from './pay-items/pay-items.service.js'
import { createPayrollInputsRouter } from './payroll-inputs/payroll-inputs.routes.js'
import type { PayrollInputService } from './payroll-inputs/payroll-inputs.service.js'
import { createPayrollPreviewRouter } from './payroll/payroll-preview.routes.js'
import type { PayrollPreviewService } from './payroll/payroll-preview.service.js'
import { createPayrollRunsRouter } from './payroll-runs/payroll-runs.routes.js'
import type { PayrollRunService } from './payroll-runs/payroll-runs.service.js'
import { createP9Router, createPayslipsRouter, createRunReportsRouter } from './reports/reports.routes.js'
import type { ReportsService } from './reports/reports.service.js'
import type { UserRepository } from './auth/auth.repository.js'
import type { TokenService } from './auth/tokens.js'
import { createNotificationsRouter } from './notifications/notifications.routes.js'
import type { NotificationService } from './notifications/notifications.service.js'
import { createEmailAdminRouter } from './email/email-admin.routes.js'
import type { EmailAdminService } from './email/email-admin.service.js'

export interface AppDeps {
  // Resolves when the database answers, rejects when it does not
  checkDatabase: () => Promise<void>
  auth: AuthService
  tokens: TokenService
  users: UserRepository
  userService: UserService
  audit: AuditRepository
  organization: OrganizationService
  departments: DepartmentService
  employees: EmployeeService
  contracts: ContractService
  payItems: PayItemService
  payrollInputs: PayrollInputService
  payrollPreview: PayrollPreviewService
  payrollRuns: PayrollRunService
  reports: ReportsService
  notifications: NotificationService
  emailAdmin: EmailAdminService
}

// Builds the Express app without starting a server, so tests can call it directly.
export function createApp(deps: AppDeps) {
  const app = express()
  app.disable('x-powered-by')
  app.use(express.json())

  // Liveness: the process is up
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  // Readiness: the process can actually serve requests (database reachable)
  app.get('/ready', async (_req, res) => {
    try {
      await deps.checkDatabase()
      res.json({ status: 'ready' })
    } catch {
      res.status(503).json({ status: 'unavailable' })
    }
  })

  const authenticate = createAuthenticate({ tokens: deps.tokens, users: deps.users })
  app.use('/auth', createAuthRouter({ auth: deps.auth, authenticate }))
  app.use('/users', createUsersRouter({ userService: deps.userService, authenticate }))
  app.use('/audit-logs', createAuditRouter({ audit: deps.audit, authenticate }))
  app.use('/organization', createOrganizationRouter({ organization: deps.organization, authenticate }))
  app.use('/departments', createDepartmentsRouter({ departments: deps.departments, authenticate }))
  app.use('/employees', createEmployeesRouter({ employees: deps.employees, authenticate }))
  app.use('/employees/:employeeId/pay-items', createPayItemsRouter({ payItems: deps.payItems, authenticate }))
  app.use('/employees/:employeeId/contracts', createContractsRouter({ contracts: deps.contracts, authenticate }))
  app.use('/payroll-inputs', createPayrollInputsRouter({ payrollInputs: deps.payrollInputs, authenticate }))
  app.use('/employees/:employeeId/payroll', createPayrollPreviewRouter({ preview: deps.payrollPreview, authenticate }))
  app.use('/payroll-runs', createPayrollRunsRouter({ payrollRuns: deps.payrollRuns, authenticate }))
  app.use('/payroll-runs/:runId/reports', createRunReportsRouter({ reports: deps.reports, authenticate }))
  app.use('/payslips', createPayslipsRouter({ reports: deps.reports, authenticate }))
  app.use('/employees/:employeeId/p9', createP9Router({ reports: deps.reports, authenticate }))
  app.use('/notifications', createNotificationsRouter({ notifications: deps.notifications, authenticate }))
  app.use('/email-outbox', createEmailAdminRouter({ emails: deps.emailAdmin, authenticate }))

  // These two must stay last
  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
