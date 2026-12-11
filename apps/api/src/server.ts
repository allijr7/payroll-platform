import { createPrismaClient } from '@payroll/database'
import { createApp } from './app.js'
import { createAuditRepository } from './audit/audit.repository.js'
import { createAuthService } from './auth/auth.service.js'
import { createUserRepository } from './auth/auth.repository.js'
import { createTokenService } from './auth/tokens.js'
import { loadEnv } from './config/env.js'
import { createUserService } from './users/users.service.js'
import { createOrganizationRepository } from './organization/organization.repository.js'
import { createOrganizationService } from './organization/organization.service.js'
import { createDepartmentRepository } from './departments/departments.repository.js'
import { createDepartmentService } from './departments/departments.service.js'
import { createEmployeeRepository } from './employees/employees.repository.js'
import { createEmployeeService } from './employees/employees.service.js'
import { createContractRepository } from './contracts/contracts.repository.js'
import { createContractService } from './contracts/contracts.service.js'
import { createPayItemRepository } from './pay-items/pay-items.repository.js'
import { createPayItemService } from './pay-items/pay-items.service.js'
import { createPayrollInputRepository } from './payroll-inputs/payroll-inputs.repository.js'
import { createPayrollInputService } from './payroll-inputs/payroll-inputs.service.js'
import { createPayrollPreviewService } from './payroll/payroll-preview.service.js'
import { createPayrollRunRepository } from './payroll-runs/payroll-runs.repository.js'
import { createPayrollRunService } from './payroll-runs/payroll-runs.service.js'
import { createReportsRepository } from './reports/reports.repository.js'
import { createReportsService } from './reports/reports.service.js'
import { createNotificationRepository } from './notifications/notifications.repository.js'
import { createNotificationService } from './notifications/notifications.service.js'
import { createEmailAdminRepository } from './email/email-admin.repository.js'
import { createEmailAdminService } from './email/email-admin.service.js'

const env = loadEnv()
const db = createPrismaClient(env.DATABASE_URL)

// Composition root: the one place where the pieces are wired together
const users = createUserRepository(db)
const tokens = createTokenService(env.JWT_SECRET, env.JWT_EXPIRES_IN_MINUTES)
const audit = createAuditRepository(db)
const auth = createAuthService({ users, tokens, audit })
const userService = createUserService({ users })
const organization = createOrganizationService({ organizations: createOrganizationRepository(db) })
const departmentRepository = createDepartmentRepository(db)
const departments = createDepartmentService({ departments: departmentRepository })
const employeeRepository = createEmployeeRepository(db)
const employees = createEmployeeService({
  employees: employeeRepository,
  departments: departmentRepository,
  users,
})
const contracts = createContractService({
  contracts: createContractRepository(db),
  employees: employeeRepository,
})
const payItemRepository = createPayItemRepository(db)
const payItems = createPayItemService({
  payItems: payItemRepository,
  employees: employeeRepository,
})
const payrollInputRepository = createPayrollInputRepository(db)
const payrollRunRepository = createPayrollRunRepository(db)
const payrollInputs = createPayrollInputService({
  inputs: payrollInputRepository,
  employees: employeeRepository,
  payItems: payItemRepository,
  runs: payrollRunRepository,
})
const payrollRuns = createPayrollRunService({ runs: payrollRunRepository })
const reports = createReportsService({ reports: createReportsRepository(db), audit })
const payrollPreview = createPayrollPreviewService({
  employees: employeeRepository,
  payItems: payItemRepository,
  inputs: payrollInputRepository,
})
const app = createApp({
  checkDatabase: async () => {
    await db.$queryRaw`SELECT 1`
  },
  auth,
  tokens,
  users,
  userService,
  audit,
  organization,
  departments,
  employees,
  contracts,
  payItems,
  payrollInputs,
  payrollPreview,
  payrollRuns,
  reports,
  notifications: createNotificationService({ notifications: createNotificationRepository(db) }),
  emailAdmin: createEmailAdminService({ emails: createEmailAdminRepository(db), audit }),
})

const server = app.listen(env.PORT, () => {
  console.log(`API listening on http://localhost:${env.PORT}`)
})

// Stop cleanly so Docker / Cloud Run shutdowns do not cut requests off mid-way
function shutdown() {
  server.close(async () => {
    await db.$disconnect()
    process.exit(0)
  })
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
