# Payroll Management System (`payroll-platform`)

A Kenya-first, browser-accessible HR and Payroll Management System built as a modular monolith in a `pnpm` monorepo. The platform manages the complete payroll lifecycle—from organization and employee setup, employment contracts, compensation structures, and payroll inputs through versioned Kenya statutory calculations, approval workflows, immutable finalization, payslip PDF generation, statutory reporting, background job scheduling, and transactional email delivery.

> **Project baseline:** This README consolidates the architectural decisions, domain rules, sequential build roadmap, security standards, and operational conventions defined in *Payroll Management System — Team Build Plan, Architecture & Learning Roadmap (Version 1.1)* across Phases 0–12 (175 working-day task estimates) and Milestones M1–M11.  
> **Document status:** Working architectural and engineering baseline. Implementation progresses sequentially by phase and milestone, stabilizing prerequisites before dependent work.

---

## Contents

- [1. System Overview](#1-system-overview)
- [2. Core Capabilities](#2-core-capabilities)
- [3. Technology Stack](#3-technology-stack)
- [4. Approved Architecture & Deployable Containers](#4-approved-architecture--deployable-containers)
- [5. Monorepo Structure & Express Layering](#5-monorepo-structure--express-layering)
- [6. Core Domain Flow & Business Rules](#6-core-domain-flow--business-rules)
- [7. Payroll Run Lifecycle & State Machine](#7-payroll-run-lifecycle--state-machine)
- [8. Kenya Statutory Compliance & Calculation Engine](#8-kenya-statutory-compliance--calculation-engine)
- [9. Asynchronous Jobs, Scheduling, Storage & Email](#9-asynchronous-jobs-scheduling-storage--email)
- [10. Security, Authorization & Data Integrity](#10-security-authorization--data-integrity)
- [11. Testing Strategy & Quality Gates](#11-testing-strategy--quality-gates)
- [12. CI/CD & Cloud Run Deployment Flow](#12-cicd--cloud-run-deployment-flow)
- [13. Sequential Build Roadmap (Phases 0–12)](#13-sequential-build-roadmap-phases-012)
- [14. Milestones (`M1`–`M11`) & Definition of Done](#14-milestones-m1m11--definition-of-done)
- [15. Local Development Setup & Workspace Commands](#15-local-development-setup--workspace-commands)
- [16. Decisions to Lock Before Production](#16-decisions-to-lock-before-production)
- [17. Official Learning & Statutory References](#17-official-learning--statutory-references)

---

## 1. System Overview

The Payroll Management System centralizes employee records, contractual compensation, recurring and variable payroll inputs, statutory deductions, multi-step payroll approvals, immutable run finalization, payslip generation, statutory compliance reports, and audit trails in a single auditable platform.

### Main Goals

1. Maintain **PostgreSQL** as the single, authoritative system of record with relational constraints and atomic database transactions for payroll-critical operations.
2. Enforce strict separation of concerns: HTTP translation in Express routes/controllers and rendering in Next.js, while all business rules, state transitions, and financial calculations live in domain services and shared packages.
3. Guarantee **immutability** of finalized payroll runs—correcting errors through explicit, auditable adjustments or reversals rather than silent in-place edits.
4. Support **versioned, effective-dated Kenya statutory rules** (PAYE, NSSF, SHIF/SHA, Housing Levy) backed by official sources, effective dates, and golden test cases.
5. Perform **decimal-safe money handling** with explicit precision and rounding rules across every calculation stage.
6. Ensure asynchronous workers (payslip PDF rendering, GCP Cloud Storage uploads, SendGrid email delivery, and scheduled jobs) are **idempotent and retry-safe**.
7. Enforce **server-side authentication, RBAC, and tenant/organization isolation** across all API endpoints and file downloads.

### Scope & Architectural Boundaries

- **Modular monolith, not microservices:** Keep `apps/api`, `apps/web`, and `apps/worker` as separate deployable containers within one `pnpm` workspace to avoid premature distributed-systems complexity.
- **BullMQ Job Schedulers over OS cron:** Use BullMQ recurring scheduling (`Job Schedulers`) for automated/recurring tasks rather than system cron jobs.
- **Zero business logic in controllers or React components:** Controllers translate HTTP requests/responses; React components render state and call API contracts.
- **No secret or key reuse:** Reference patterns must never reuse external secrets, signing keys, or environment values.

---

## 2. Core Capabilities

| Domain Area | System Capability |
|---|---|
| **Organizations & Structure** | Multi-tenant organization management, departments, and strict server-side tenant scoping |
| **Employee Management** | Employee profiles, onboarding records, active/inactive lifecycle, and role-based access |
| **Contracts & Compensation** | Employment contracts, salary structures, recurring earnings/allowances, deductions, and effective-dated rules |
| **Payroll Inputs** | Attendance inputs, overtime/extra earnings, bonuses/commissions, deductions/adjustments, and taxable vs. non-taxable classification |
| **Calculation Engine** | Reproducible, versioned rule pipeline for gross earnings, reliefs/exemptions, PAYE, NSSF, SHIF, Housing Levy, and net pay |
| **Payroll Run & Approval** | Period locking, batch employee selection, pre-approval validation/exception reporting, RBAC approval workflow, and immutable finalization snapshots |
| **Payslips & Reports** | PDF payslip generation, payroll register, PAYE report, NSSF report, SHIF report, and P9 tax deduction card report |
| **Storage & Delivery** | Secure payslip PDF storage in GCP Cloud Storage with authenticated access/signed URLs and transactional email notifications via Nodemailer + SendGrid |
| **Background Automation** | Redis + BullMQ workers with idempotent retries and recurring Job Schedulers |
| **Audit & Governance** | Comprehensive audit logs for sensitive mutations, approvals, finalizations, and administrative interventions |

---

## 3. Technology Stack

| Layer / Concern | Approved Technology | Purpose |
|---|---|---|
| **Runtime & Language** | Node.js ($\ge 22$) + TypeScript | End-to-end static typing across API, worker, web, and shared packages |
| **Workspace Manager** | `pnpm` (`12.9.1`) | Fast, strict monorepo dependency management and workspace task orchestration |
| **Backend API** | Express | REST API routing, middleware pipeline, and HTTP request/response handling |
| **Database & ORM** | PostgreSQL + Prisma | Relational system of record, schema migrations, constraints, and transactional queries |
| **Schema Validation** | Zod (`packages/validation`) | Runtime request, input, and payload validation shared across client and server |
| **Background Jobs** | BullMQ + Redis | Asynchronous queue processing, retries, and recurring Job Schedulers |
| **PDF Generation** | Puppeteer or `@react-pdf/renderer` | Server-side payslip and report PDF rendering (single engine locked for MVP) |
| **Transactional Email** | Nodemailer + SendGrid (`packages/email`) | Automated payslip and payroll notification email delivery |
| **Frontend Application** | Next.js + Tailwind CSS + shadcn/ui | Admin operations console and employee self-service portal |
| **Authentication** | JWT + `bcrypt` | Secure password hashing and stateless/verifiable API authentication |
| **Object Storage** | GCP Cloud Storage (`packages/storage`) | Private, durable storage for generated payslip PDFs |
| **Containers & Hosting** | Docker + GCP Cloud Run | Separate deployable containers for API, web frontend, and worker |
| **CI/CD** | GitHub Actions | Automated PR verification, container builds, and staged/production deployments |

---

## 4. Approved Architecture & Deployable Containers

The system is designed as a **three-container modular monolith** backed by PostgreSQL, Redis, GCP Cloud Storage, and SendGrid.

```mermaid
flowchart TB
    Browser["Client Browser<br/>Admin Console & Employee Self-Service"]
    Web["Next.js Web Container<br/>(apps/web)"]
    API["Express TypeScript API Container<br/>(apps/api)"]
    DB[("PostgreSQL Database<br/>(Prisma ORM — System of Record)")]
    Redis[("Redis<br/>(Queues & Job Schedulers)")]
    Worker["BullMQ Worker Container<br/>(apps/worker)"]
    PDF["PDF Renderer<br/>(Puppeteer / @react-pdf/renderer)"]
    GCS["GCP Cloud Storage<br/>(Private Payslip PDFs)"]
    Email["Nodemailer + SendGrid<br/>(Transactional Email)"]

    Browser <-->|"HTTPS"| Web
    Browser <-->|"HTTPS / JSON + JWT"| API
    Web <-->|"REST API"| API
    API <-->|"Transactional SQL / Prisma"| DB
    API -->|"Enqueue Jobs / Schedule"| Redis
    Worker <-->|"Consume / Retry / Idempotency"| Redis
    Worker <-->|"Read Snapshots / Update Status"| DB
    Worker -->|"Render Payslip"| PDF
    Worker -->|"Upload PDF"| GCS
    Worker -->|"Dispatch Notification"| Email
```

### Container Responsibilities

1. **`apps/web` (Next.js Frontend):** Renders admin workflows (organizations, employees, contracts, compensation, payroll inputs, run review, approvals, reports) and employee self-service views (profile, payslip history, secure downloads).
2. **`apps/api` (Express Backend):** Enforces authentication, RBAC, tenant scoping, Zod validation, transactional domain mutations, payroll calculation orchestration, audit logging, and enqueueing background jobs.
3. **`apps/worker` (BullMQ Worker):** Executes asynchronous and recurring jobs—rendering payslip PDFs, uploading artifacts to GCP Cloud Storage, sending emails via Nodemailer/SendGrid, and running scheduled workflows.

> **Cloud Run operational note:** Validate Cloud Run lifecycle, CPU allocation, minimum instances, and scaling settings for `apps/worker` before production so long-running queue consumers are not throttled mid-job.

---

## 5. Monorepo Structure & Express Layering

```text
payroll-platform/
├── apps/
│   ├── api/                  # Express TypeScript REST API
│   ├── web/                  # Next.js frontend application
│   └── worker/               # BullMQ background workers & Job Schedulers
├── packages/
│   ├── config/               # Shared TypeScript, ESLint & tooling configuration
│   ├── contracts/            # Shared domain types, DTOs, constants & pure calculation logic
│   ├── database/             # Prisma schema, migrations, SQL rules & generated client
│   ├── email/                # Nodemailer + SendGrid transport & email templates
│   ├── storage/              # GCP Cloud Storage upload & signed-URL helpers
│   ├── test-utils/           # Shared test fixtures, factories & database helpers
│   ├── ui/                   # Shared shadcn/ui component primitives
│   └── validation/           # Shared Zod input & payload validation schemas
├── docs/                     # Requirements, ADRs, statutory rules, API specs & runbooks
├── infra/                    # Dockerfiles, compose & deployment configurations
├── .github/                  # GitHub Actions CI workflows, PR template & CODEOWNERS
├── pnpm-workspace.yaml
├── package.json
└── README.md
```

### Express Request Layering

Every HTTP endpoint in `apps/api` follows a strict unidirectional layering convention:

```text
Routes ──▶ Middleware (Auth, RBAC, Tenant, Zod) ──▶ Controllers ──▶ Services / Use-Cases ──▶ Prisma Data Access
```

- **Routes:** Define URL paths, HTTP methods, and attach middleware chains.
- **Middleware:** Verify JWT authentication, check active account status, enforce RBAC permissions, bind tenant scope, and validate request bodies/params/queries with Zod.
- **Controllers:** Translate validated HTTP inputs into service calls and format HTTP status codes and JSON responses.
- **Services / Use-Cases:** Execute business logic, state-machine guards, decimal calculations, audit log creation, and Prisma transactions.
- **Prisma Data Access:** Persist and query relational records in PostgreSQL.

---

## 6. Core Domain Flow & Business Rules

The end-to-end payroll domain progresses across ten linked stages:

```text
Organization ─▶ Employee ─▶ Employment Contract ─▶ Compensation ─▶ Payroll Inputs
     ─▶ Payroll Run ─▶ Calculation ─▶ Approval ─▶ Finalization ─▶ Payslips/Reports & Storage/Email
```

### Non-Negotiable Domain Rules

1. **PostgreSQL is the system of record:** All core entities, calculation results, snapshots, and audit records reside in PostgreSQL with foreign-key constraints and atomic transactions.
2. **Finalized payroll is immutable:** Once a payroll run reaches `FINALIZED`, its line items and statutory figures cannot be edited in place. Corrections require explicit adjustment runs or reversal entries.
3. **Effective-dated statutory rules:** Statutory rates, tax bands, reliefs, and caps carry effective dates and official citations so historical runs remain reproducible and auditable.
4. **Decimal-safe arithmetic:** Monetary values use fixed-precision decimal arithmetic (never IEEE-754 binary floating-point numbers) with documented rounding rules at each step.
5. **Mandatory audit trail:** Sensitive mutations—including compensation edits, payroll input overrides, run approvals, finalizations, reversals, and role changes—emit immutable audit log entries recording actor, timestamp, target, before/after state, and reason.
6. **Strict tenant & role isolation:** Every query and mutation is scoped by organization/tenant and verified against the authenticated user's role on the server.
7. **Idempotent background jobs:** Queue jobs use deterministic job IDs / idempotency keys so worker retries never duplicate payslip records, Cloud Storage uploads, or employee emails.

---

## 7. Payroll Run Lifecycle & State Machine

Payroll runs move through explicit states with server-enforced transition guards, period locking, and audited cancellation/reversal paths.

```mermaid
stateDiagram-v2
    [*] --> DRAFT: Create payroll run for period
    DRAFT --> CALCULATING: Trigger batch calculation
    CALCULATING --> CALCULATED: All eligible employees calculated
    CALCULATING --> DRAFT: Calculation error / abort
    CALCULATED --> PENDING_APPROVAL: Pass validation & submit for review
    PENDING_APPROVAL --> CALCULATED: Reviewer rejects / requests corrections
    PENDING_APPROVAL --> APPROVED: Authorized approver signs off
    APPROVED --> FINALIZED: Lock period & persist immutable snapshot
    FINALIZED --> PAID: Disbursement confirmed
    DRAFT --> CANCELLED: Cancel draft run
    CALCULATED --> CANCELLED: Cancel unapproved run
    FINALIZED --> REVERSED: Explicit audited reversal / adjustment
```

### Lifecycle Controls

- **Period Locking:** Prevents concurrent overlapping runs for the same pay group/period and blocks unauthorized edits to contracts or inputs while a run is calculating or pending approval.
- **Batch Employee Selection & Exception Reporting:** Identifies active employees with valid contracts for the pay period and flags exceptions (missing KRA PIN, missing NSSF/SHIF numbers, zero/negative net pay, missing bank details) before approval.
- **Approval Workflow + RBAC:** Separates payroll preparation from payroll approval so unauthorized users cannot self-approve or finalize runs.
- **Immutable Finalization Snapshot:** Captures frozen employee, compensation, input, statutory-rule, and line-item values at finalization time so downstream payslips and statutory reports never drift even if employee records change later.

---

## 8. Kenya Statutory Compliance & Calculation Engine

The calculation engine executes a deterministic, testable rule pipeline for each employee in a payroll run:

1. **Effective-Date Resolution:** Resolves the active employment contract, salary structure, recurring allowances/deductions, period variable inputs, and statutory rule version valid for the pay period.
2. **Gross Earnings Aggregation:** Combines basic salary, taxable allowances, non-taxable allowances, overtime, bonuses, and commissions.
3. **Pre-Tax & Statutory Deductions:** Computes pension/NSSF contributions and allowable pre-tax deductions.
4. **PAYE (Pay As You Earn — KRA):** Applies current graduated KRA income tax bands, personal relief, insurance/mortgage/affordable-housing reliefs, and valid exemptions.
5. **NSSF (National Social Security Fund):** Computes Tier I and Tier II employee and employer contributions according to the effective statutory schedule.
6. **SHIF / SHA (Social Health Authority):** Computes statutory Social Health Insurance Fund deductions based on effective rates and minimums.
7. **Affordable Housing Levy:** Computes statutory employee and employer Housing Levy deductions.
8. **Net Pay & Employer Cost Reconciliation:** Deducts post-tax deductions/loans, validates non-negative net pay constraints, and records employer statutory liabilities.

> **Statutory Verification Rule:** Before every production release, verify current KRA PAYE bands, personal relief, NSSF tiers, SHIF rates, and Housing Levy rules against official government publications. Record the official source URL, gazette/notice reference, effective date, and golden test vectors in the repository.

---

## 9. Asynchronous Jobs, Scheduling, Storage & Email

### Request-to-Worker Execution Flow

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Payroll Admin
    participant API as Express API
    participant DB as PostgreSQL
    participant Redis as Redis / BullMQ
    participant Worker as BullMQ Worker
    participant GCS as GCP Cloud Storage
    participant Mail as Nodemailer / SendGrid

    Admin->>API: POST /payroll-runs/:id/finalize
    API->>DB: Begin transaction
    API->>DB: Verify APPROVED state & lock run
    API->>DB: Write immutable finalization snapshot
    API->>DB: Transition run to FINALIZED + write AuditLog
    API->>DB: Commit transaction
    API->>Redis: Enqueue idempotent payslip-generation jobs
    API-->>Admin: 200 OK (Run finalized, payslip generation queued)

    Worker->>Redis: Dequeue payslip job (jobId = runId:employeeId)
    Worker->>DB: Read immutable payslip snapshot
    Worker->>Worker: Render PDF payslip
    Worker->>GCS: Upload PDF to private bucket path
    Worker->>DB: Record payslip artifact metadata & storage key
    Worker->>Mail: Send payslip notification email via SendGrid
    Worker->>DB: Mark delivery status & audit event
```

### Operational Guarantees

- **BullMQ Job Schedulers:** Recurring schedules (such as scheduled input reminders, report digests, or draft run preparation) use BullMQ's current Job Schedulers API pinned to the repository's BullMQ version.
- **Private Cloud Storage Objects:** Payslip PDFs are never publicly readable. Employees and administrators download payslips through authenticated API routes that verify ownership/role and either stream the file or issue short-lived signed URLs.
- **Email Failure Isolation:** SendGrid/SMTP errors trigger controlled BullMQ exponential-backoff retries without rolling back finalized payroll records.

---

## 10. Security, Authorization & Data Integrity

| Security Domain | Enforced Standard |
|---|---|
| **Password Storage** | Hashed with `bcrypt` using strong cost factors; plaintext passwords are never stored or logged |
| **Token & Secret Management** | JWT signing keys, database credentials, SendGrid API keys, and GCP credentials live in managed environment/secret stores—never committed to Git |
| **Authentication & RBAC** | Every protected route verifies JWT validity, active user status, role permissions, and organization/tenant membership on the server |
| **Input Validation** | All external payloads (API bodies, query parameters, path params) are validated with strict Zod schemas before reaching services |
| **Log Redaction** | Structured logs exclude passwords, JWTs, bank account numbers, KRA PINs, national IDs, and raw salary payloads |
| **Storage & IAM** | Least-privilege GCP IAM service accounts for Cloud Run containers; private Cloud Storage buckets with authenticated access |
| **Schema Governance** | All PostgreSQL schema changes go through reviewed Prisma migrations (`packages/database`); direct manual edits to production databases are prohibited |

---

## 11. Testing Strategy & Quality Gates

| Test Layer | Scope & Verification Focus |
|---|---|
| **Unit & Golden Tests** | Gross earnings, PAYE bands, NSSF tiers, SHIF, Housing Levy, reliefs, rounding precision, effective-date resolution, and Zod validators |
| **Integration Tests** | Express routes/controllers/services executing real transactional workflows against PostgreSQL via Prisma |
| **Authorization & Tenant Tests** | Cross-organization access attempts, privilege escalation checks, and role boundary enforcement |
| **Queue & Idempotency Tests** | BullMQ worker execution, retry behavior on transient failures, and duplicate-job protection |
| **PDF & Storage Tests** | Payslip data completeness, PDF rendering integrity, and GCP Cloud Storage upload/retrieval permissions |
| **Email Tests** | Template rendering and graceful handling of SendGrid delivery errors |
| **End-to-End (E2E) Tests** | Complete workflow: employee setup $\rightarrow$ compensation $\rightarrow$ inputs $\rightarrow$ calculation $\rightarrow$ approval $\rightarrow$ finalization $\rightarrow$ payslip & statutory reports |
| **Regression Suite** | Every production or staging defect is converted into an automated regression test before closing |

---

## 12. CI/CD & Cloud Run Deployment Flow

1. **Pull Request Verification (`GitHub Actions`):**
   - Triggered on every PR and push targeting `main`.
   - Runs `pnpm install --frozen-lockfile`, `pnpm db:generate`, `pnpm typecheck`, `pnpm test`, and `pnpm build`.
   - Protected `main` ruleset requires PR review (`CODEOWNERS`) and a passing `verify` status check before merge.
2. **Container Build & Staging Release:**
   - Builds Docker images for `apps/api`, `apps/web`, and `apps/worker`.
   - Runs reviewed Prisma database migrations against staging, deploys services to GCP Cloud Run staging, and executes health and smoke tests.
3. **Production Release & Rollback:**
   - Approved release promotes verified container images to GCP Cloud Run production, runs post-deploy health checks, monitors logs/metrics, and maintains a documented rollback procedure.

---

## 13. Sequential Build Roadmap (Phases 0–12)

Total sequential planning estimate: **175 working days** (task estimates, not fixed calendar dates; if a phase slips, shift downstream dates rather than skipping prerequisites or stabilization windows).

| Phase | Focus Area | Allocation | Key Deliverables |
|---|---|---:|---|
| **Phase 0** | Product Discovery & Architecture | 10 days | Requirements, glossary, MVP scope, RBAC matrix, state diagrams, domain ERD, ADRs, monorepo bootstrap |
| **Phase 1** | Platform Foundation | 10 days | Env config, PostgreSQL + Prisma migrations, Express middleware/error conventions, JWT + `bcrypt` auth, RBAC middleware, audit-log foundation |
| **Phase 2** | Organization & Employees | 15 days | Organization & department schemas/APIs, Employee Prisma model, Zod schemas, CRUD endpoints, employee UI, tests & bug-fix window |
| **Phase 3** | Employment & Compensation | 15 days | Employment contracts, salary structures, earnings/allowances, deductions, effective-dated compensation rules, compensation UI & integration tests |
| **Phase 4** | Payroll Inputs | 15 days | Attendance/input model, overtime/extra earnings, bonuses/commissions, deductions/adjustments, taxable/non-taxable classification, input API/UI |
| **Phase 5** | Calculation Engine | 20 days | Engine rule pipeline, gross earnings, deduction pipeline, PAYE, NSSF, SHIF, Housing Levy, reliefs/effective-date resolver, golden tests |
| **Phase 6** | Payroll Run, Approval & Finalization | 15 days | Period locking, batch selection, calculation orchestration, validation/exception reporting, RBAC approval, immutable finalization snapshot, run UI |
| **Phase 7** | Payslips & Reporting | 15 days | Payslip data contract, PDF template/generation, GCP Cloud Storage integration, payroll register, PAYE/NSSF/SHIF/P9 reports |
| **Phase 8** | Jobs, Scheduling & Email | 10 days | Redis + BullMQ setup, payslip/report worker, BullMQ Job Schedulers, Nodemailer + SendGrid integration, retry/idempotency |
| **Phase 9** | Frontend & Self-Service | 15 days | Next.js dashboard shell, Tailwind theme, shadcn/ui setup, employee profile, payroll review, reports center, payslip history/download, accessibility pass |
| **Phase 10** | Security & Hardening | 15 days | Security headers/rate limiting, tenant-isolation tests, audit review, structured logging, health checks, Cloud Run config, IAM review, DB backup/restore, scans |
| **Phase 11** | CI/CD & Release Infrastructure | 10 days | GitHub Actions PR CI, DB/integration test pipeline, Docker builds, Cloud Run staging & production, rollback procedure, release runbook |
| **Phase 12** | Final QA & MVP Release | 10 days | End-to-end suite, regression pass, performance/load verification, security regression, handover documentation, release-candidate stabilization |

---

## 14. Milestones (`M1`–`M11`) & Definition of Done

### Milestones

| Milestone | Target Outcome |
|---|---|
| **M1** | Foundation: monorepo, Express, Prisma/PostgreSQL, auth, RBAC, and audit logging |
| **M2** | Organization, employee, contract, and compensation domains operational |
| **M3** | Validated payroll inputs (recurring and variable) |
| **M4** | Reproducible Kenya payroll calculation engine verified with golden tests |
| **M5** | Multi-step approval workflow and immutable payroll finalization |
| **M6** | Payslips and statutory reports generated, stored in Cloud Storage, and securely retrieved |
| **M7** | BullMQ scheduling, background workers, and transactional email notifications |
| **M8** | Admin console and employee self-service UI complete end-to-end |
| **M9** | Security hardening, observability, backup/restore, and IAM audit complete |
| **M10** | GitHub Actions + Docker + GCP Cloud Run staging and production pipelines live |
| **M11** | Final QA sign-off and MVP release |

### Definition of Done (Every Feature / PR)

- [ ] Implementation complete on a focused feature branch with a small, reviewable PR.
- [ ] Zod validation and server-side RBAC / tenant checks enforced on all endpoints.
- [ ] Unit, integration, and regression tests added and passing locally and in CI.
- [ ] Sensitive mutations emit structured audit log records.
- [ ] Relevant documentation (`README.md`, ADRs, API docs, or runbooks) updated.
- [ ] GitHub Actions `verify` check passes with zero errors and no tracked defects left unowned.

---

## 15. Local Development Setup & Workspace Commands

### Prerequisites

- **Node.js:** `>= 22` (matches `.nvmrc`)
- **pnpm:** `12.9.1` (enable via `corepack enable`)
- **PostgreSQL:** Local or containerized PostgreSQL instance
- **Redis:** Local or containerized Redis instance (required for BullMQ workers and schedulers)

### Environment Setup

1. Clone the repository and install dependencies:
   ```bash
   git clone https://github.com/allijr7/payroll-platform.git
   cd payroll-platform
   pnpm install --frozen-lockfile
   ```
2. Copy environment templates and configure local secrets (never commit `.env` files):
   ```bash
   cp .env.example .env
   cp apps/web/.env.example apps/web/.env.local
   ```
3. Generate the Prisma client and apply migrations:
   ```bash
   pnpm db:generate
   pnpm db:migrate
   ```

### Common Monorepo Scripts

| Command | Description |
|---|---|
| `pnpm dev` | Run workspace apps in parallel development mode |
| `pnpm dev:api` | Start the Express API (`@payroll/api`) in watch mode |
| `pnpm dev:web` | Start the Next.js frontend (`@payroll/web`) in dev mode |
| `pnpm db:generate` | Generate the Prisma client (`@payroll/database`) |
| `pnpm db:migrate` | Run Prisma database migrations |
| `pnpm db:status` | Check Prisma migration status |
| `pnpm create-admin` | Provision an initial administrator account |
| `pnpm typecheck` | Run TypeScript typechecking across all packages and apps |
| `pnpm test` | Execute unit and integration test suites across the workspace |
| `pnpm build` | Build all packages and deployable applications |

---

## 16. Decisions to Lock Before Production

Before promoting the MVP to production, formally confirm and record ADRs for:

1. **MVP PDF Rendering Engine:** Lock either **Puppeteer** or **`@react-pdf/renderer`** and standardize payslip/report templates around that choice.
2. **Pinned Dependency Versions:** Lock exact dependency versions in `pnpm-lock.yaml` and align official documentation references to those versions.
3. **Cloud Run Worker Execution Model:** Validate CPU/instance lifecycle settings on GCP Cloud Run for `apps/worker` so BullMQ consumers and Job Schedulers run reliably without unexpected throttling.
4. **Current Kenya Statutory Rates Verification:** Re-verify official KRA PAYE bands, personal relief, NSSF Tier I/II limits, SHIF rates, and Housing Levy rules immediately prior to production go-live.

---

## 17. Official Learning & Statutory References

### Engineering & Security Standards

- **Node.js & TypeScript:** [Node.js API Docs](https://nodejs.org/docs/latest/api/) | [TypeScript Docs](https://www.typescriptlang.org/docs/)
- **Backend & Data:** [Express Docs](https://expressjs.com/) | [PostgreSQL Docs](https://www.postgresql.org/docs/) | [Prisma ORM Docs](https://www.prisma.io/docs/orm) | [Zod Docs](https://zod.dev/)
- **Queues & Scheduling:** [BullMQ Docs](https://docs.bullmq.io/) | [BullMQ Job Schedulers](https://docs.bullmq.io/guide/job-schedulers/) | [Redis Docs](https://redis.io/docs/latest/)
- **PDF & Email:** [Puppeteer](https://pptr.dev/) | [@react-pdf/renderer](https://react-pdf.org/) | [Nodemailer](https://nodemailer.com/) | [SendGrid Docs](https://www.twilio.com/docs/sendgrid)
- **Frontend:** [Next.js Docs](https://nextjs.org/docs) | [Tailwind CSS Docs](https://tailwindcss.com/docs) | [shadcn/ui Docs](https://ui.shadcn.com/docs)
- **Infrastructure & CI/CD:** [Docker Docs](https://docs.docker.com/) | [GitHub Actions Docs](https://docs.github.com/en/actions) | [GCP Cloud Run Docs](https://cloud.google.com/run/docs) | [GCP Cloud Storage Docs](https://cloud.google.com/storage/docs)
- **Security Standards:** [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/) | [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) | [JWT RFC 7519](https://www.rfc-editor.org/rfc/rfc7519)

### Kenya Statutory Authorities

- **Kenya Revenue Authority (PAYE & P9):** https://www.kra.go.ke/
- **National Social Security Fund (NSSF):** https://www.nssf.or.ke/
- **Social Health Authority (SHIF / SHA):** https://sha.go.ke/
- **Government of Kenya Official Portal:** https://www.kenya.go.ke/