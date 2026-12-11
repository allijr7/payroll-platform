import type { Metadata } from 'next'
import { Calculator, CalendarCheck, FileText, Users } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@payroll/ui'
import { LoginForm } from './login-form'

export const metadata: Metadata = { title: 'Sign in' }

const FEATURES = [
  { icon: Calculator, text: 'PAYE, NSSF, SHIF and Housing Levy calculated for you' },
  { icon: CalendarCheck, text: 'Employees, departments and approvals in one place' },
  { icon: FileText, text: 'Payslips and statutory reports, ready when payroll is done' },
]

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ expired?: string }> }) {
  const { expired } = await searchParams

  return (
    <div className="flex min-h-screen">
      <aside className="hidden flex-1 flex-col justify-center bg-linear-to-br from-brand-from to-brand-to p-14 text-white md:flex">
        <div className="mb-6 flex size-12 items-center justify-center rounded-xl bg-white/20">
          <Users className="size-6" aria-hidden />
        </div>
        <h1 className="mb-3 text-3xl font-semibold leading-tight">Payroll Management System</h1>
        <p className="mb-10 max-w-md text-white/85">Accurate, auditable payroll for Kenyan organizations.</p>
        <ul className="flex flex-col gap-4">
          {FEATURES.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3 text-sm">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/15">
                <Icon className="size-4" aria-hidden />
              </span>
              {text}
            </li>
          ))}
        </ul>
      </aside>

      <main className="flex flex-1 items-center justify-center p-6">
        <Card className="w-full max-w-sm">
          <CardHeader>
            <CardTitle className="text-xl">Welcome back</CardTitle>
            <CardDescription>Sign in to your account</CardDescription>
          </CardHeader>
          <CardContent>
            <LoginForm expired={expired === '1'} />
          </CardContent>
        </Card>
      </main>
    </div>
  )
}
