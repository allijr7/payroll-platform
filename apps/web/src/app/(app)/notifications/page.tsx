import type { Metadata } from 'next'
import type { NotificationListDto } from '@payroll/contracts'
import { Alert, Button, Card, CardContent } from '@payroll/ui'
import { apiRequest } from '../../../lib/api'
import { requireUser } from '../../../lib/auth'
import { failureMessage } from '../../../lib/failure-message'
import { formatWhen } from '../../../lib/run-view'
import { markAllReadAction, openNotificationAction } from './actions'

export const metadata: Metadata = { title: 'Notifications' }

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ problem?: string }> }) {
  await requireUser() // everyone signed in has notifications, and sees only their own
  const { problem } = await searchParams
  const result = await apiRequest<NotificationListDto>('/notifications')
  if (!result.ok) return <Alert variant="error">{failureMessage(result)}</Alert>
  const { notifications, unreadCount } = result.data

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Notifications</h1>
          <p className="text-sm text-muted-foreground">
            {unreadCount > 0 ? `You have ${unreadCount} unread.` : 'You are all caught up.'}
          </p>
        </div>
        {unreadCount > 0 && (
          <form action={markAllReadAction}>
            <Button type="submit" variant="outline" size="sm">Mark all as read</Button>
          </form>
        )}
      </div>

      {problem && <Alert variant="error">That notification could not be opened. Please try again.</Alert>}

      {notifications.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No notifications yet. You will be told here when something needs your attention: a payslip is ready, or a payroll run is waiting for you.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {notifications.map((n) => {
            const unread = n.readAt === null
            return (
              <li key={n.id}>
                <Card className={unread ? 'border-primary' : ''}>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <p className={unread ? 'font-semibold' : 'font-medium text-muted-foreground'}>
                        {unread && <span className="mr-2 inline-block size-2 rounded-full bg-primary align-middle" aria-label="Unread" />}
                        {n.title}
                      </p>
                      <p className="text-sm text-muted-foreground">{n.body}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{formatWhen(n.createdAt)}</p>
                    </div>
                    <form action={openNotificationAction}>
                      <input type="hidden" name="id" value={n.id} />
                      <Button type="submit" variant={unread ? 'default' : 'outline'} size="sm">Open</Button>
                    </form>
                  </CardContent>
                </Card>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}