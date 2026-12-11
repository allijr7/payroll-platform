// PAYSLIP_READY goes to employees when their run is finalized. The other three are about the payroll run
// itself and go to the people who have something to do about it.
export const NOTIFICATION_KINDS = ['PAYSLIP_READY', 'RUN_SUBMITTED', 'RUN_APPROVED', 'RUN_SENT_BACK'] as const
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]

export interface NotificationDto {
  id: string
  kind: NotificationKind
  title: string
  body: string
  href: string // where to go: always a path inside the app
  readAt: string | null
  createdAt: string
}

export interface NotificationListDto {
  notifications: NotificationDto[]
  unreadCount: number // all the unread ones, not just those in the list
}