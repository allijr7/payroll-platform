'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Banknote, Building2, CalendarDays, ChartColumn, LogOut, Receipt, ShieldCheck, Users, Bell } from 'lucide-react'
import { cn } from '@payroll/ui'
import type { AuthUser } from '@payroll/contracts'
import { logoutAction } from '../app/login/actions'
import { ROLE_LABELS } from '../lib/format'
import type { NavItem } from '../lib/nav'
import { badgeLabel } from '../lib/notification-view'

const ICONS = { users: Users, building: Building2, shield: ShieldCheck, calendar: CalendarDays, banknote: Banknote, chart: ChartColumn, receipt: Receipt, bell: Bell } as const

export function Sidebar({ user, items, unreadCount = 0 }: { user: AuthUser; items: NavItem[]; unreadCount?: number }) {
  const pathname = usePathname()

  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col bg-linear-to-b from-brand-from to-brand-to text-white">
      <div className="border-b border-white/15 p-5">
        <div className="mb-3 flex size-9 items-center justify-center rounded-lg bg-white/20">
          <Users className="size-4" aria-hidden />
        </div>
        <p className="text-sm font-semibold leading-tight">Payroll Management System</p>
      </div>

      <nav className="flex-1 py-3" aria-label="Main">
        <p className="px-5 pb-2 text-[11px] font-medium uppercase tracking-wider text-white/55">Menu</p>
        {items.map(({ href, label, icon }) => {
          const Icon = ICONS[icon]
          const active = pathname === href || pathname.startsWith(`${href}/`)
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex items-center gap-3 border-l-[3px] px-5 py-2.5 text-sm transition-colors',
                active
                  ? 'border-white bg-white/15 font-medium text-white'
                  : 'border-transparent text-white/80 hover:bg-white/10 hover:text-white',
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
              {href === '/notifications' && badgeLabel(unreadCount) && (
                <span className="ml-auto rounded-full bg-white px-1.5 text-[11px] font-semibold leading-5 text-brand-to" aria-label={`${unreadCount} unread`}>
                  {badgeLabel(unreadCount)}
                </span>
              )}
            </Link>
          )
        })}
      </nav>

      <div className="border-t border-white/15 p-4">
        <Link
          href="/account"
          aria-current={pathname === '/account' ? 'page' : undefined}
          className="-mx-2 mb-3 block rounded-md px-2 py-1 transition-colors hover:bg-white/10"
        >
          <p className="truncate text-sm font-medium" title={user.email}>
            {user.email}
          </p>
          <p className="text-xs text-white/70">{ROLE_LABELS[user.role]} · Account</p>
        </Link>
        <form action={logoutAction}>
          <button
            type="submit"
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-white/35 px-3 py-2 text-xs transition-colors hover:bg-white/10"
          >
            <LogOut className="size-3.5" aria-hidden />
            Sign out
          </button>
        </form>
      </div>
    </aside>
  )
}
