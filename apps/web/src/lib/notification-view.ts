// The number shown on the menu: nothing when there is nothing to say, and "99+" rather than a huge number
export function badgeLabel(unreadCount: number): string {
  if (!Number.isFinite(unreadCount) || unreadCount <= 0) return ''
  return unreadCount > 99 ? '99+' : String(unreadCount)
}

// Where opening a notification may send you. The link comes from the API, which builds it from its own ids, but it is
// still checked here: only a path inside this app is followed, never another site, however it is written.
export function isSafeInternalPath(href: string): boolean {
  if (!href.startsWith('/')) return false // not a path: a full address, "javascript:", nothing at all...
  if (href.startsWith('//') || href.includes('\\')) return false // "//evil.example" and "/\evil.example" both mean another site
  return !/[\u0000-\u001f]/.test(href) // no control characters, which some browsers quietly drop
}