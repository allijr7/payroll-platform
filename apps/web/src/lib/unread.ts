import 'server-only'
import { apiRequest } from './api'

// How many unread notifications this person has, for the menu. If it cannot be worked out for any reason the
// answer is "none": the menu must never break the page it sits beside because a badge could not be fetched.
export async function getUnreadCount(): Promise<number> {
  const result = await apiRequest<{ unreadCount: number }>('/notifications/unread-count')
  return result.ok && Number.isFinite(result.data.unreadCount) ? result.data.unreadCount : 0
}