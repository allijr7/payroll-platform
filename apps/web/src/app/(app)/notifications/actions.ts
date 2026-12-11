'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import type { NotificationDto } from '@payroll/contracts'
import { apiRequest } from '../../../lib/api'
import { isSafeInternalPath } from '../../../lib/notification-view'

// Public endpoints, like every Server Action. They only ever act for the signed-in person: the API takes who that is
// from their session, so there is no way to mark someone else's notification.

// Marks one notification read, then takes you to what it is about
export async function openNotificationAction(formData: FormData): Promise<void> {
  const id = z.uuid().safeParse(formData.get('id'))
  if (!id.success) redirect('/notifications?problem=1')

  const result = await apiRequest<{ notification: NotificationDto }>(`/notifications/${id.data}/read`, { method: 'POST' })
  if (!result.ok) redirect('/notifications?problem=1')

  revalidatePath('/', 'layout') // the number on the menu has changed
  const { href } = result.data.notification
  redirect(isSafeInternalPath(href) ? href : '/notifications')
}

export async function markAllReadAction(): Promise<void> {
  const result = await apiRequest('/notifications/read-all', { method: 'POST' })
  if (!result.ok) redirect('/notifications?problem=1')
  revalidatePath('/', 'layout')
  redirect('/notifications')
}