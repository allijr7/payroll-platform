# Payroll Platform

A full-stack HR and Payroll Management System for managing employee records, salaries, statutory deductions, pay runs, and payroll reporting.

## Features
- **Employee Management:** Onboarding, job roles, departments, and compensation profiles.
- **Payroll Processing:** Automated pay runs, allowances, deductions, and net pay calculation.
- **Payslips & Reports:** Period summaries, audit logs, and exportable payroll records.
- **Role-Based Access Control:** Separate permissions for administrators, HR/payroll officers, and employees.

## Tech Stack
- **Frontend:** Next.js, TypeScript
- **Backend:** Node.js, Express, TypeScript
- **Database:** PostgreSQL, Prisma ORM

## Local Setup

1. Clone the repository:
   `git clone https://github.com/allijr7/payroll-platform.git` and `cd payroll-platform`

2. Configure environment variables:
   Copy `.env.example` to `.env` and update database and auth secrets.

3. Install dependencies and run migrations:
   `pnpm install` and `pnpm prisma migrate dev`

4. Start the development servers:
   `pnpm dev`

## Branching & Contribution Workflow
Direct pushes to `main` are blocked. All changes must go through a Pull Request and be reviewed before merging:

1. Pull the latest `main`: `git checkout main && git pull origin main`
2. Create a feature branch (`feat/<name>`, `fix/<name>`, or `chore/<name>`): `git checkout -b feat/employee-pay-runs`
3. Stage, commit, and push your branch: `git add . && git commit -m "feat: add employee pay run calculation"` then `git push -u origin feat/employee-pay-runs`
4. Open a **Pull Request** targeting `main` and request a review from `@allijr7`.
