import { requireUser } from '../../lib/auth'
import { navFor } from '../../lib/nav'
import { Sidebar } from '../../components/sidebar'
import { getUnreadCount } from '../../lib/unread'

// Every page in this folder needs a logged-in user. The API decides who that is.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser()
  const unreadCount = await getUnreadCount()
  return (
    <div className="flex min-h-screen">
      <Sidebar user={user} items={navFor(user.role)} unreadCount={unreadCount} />
      <main className="min-w-0 flex-1 p-6 lg:p-8">{children}</main>
    </div>
  )
}
