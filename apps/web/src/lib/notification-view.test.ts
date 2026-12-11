import { describe, expect, it } from 'vitest'
import { badgeLabel, isSafeInternalPath } from './notification-view'

describe('badgeLabel', () => {
  it('shows nothing when there is nothing to say', () => {
    for (const n of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(badgeLabel(n)).toBe('')
  })
  it('shows the number, up to 99, and "99+" beyond', () => {
    expect(badgeLabel(1)).toBe('1')
    expect(badgeLabel(99)).toBe('99')
    expect(badgeLabel(100)).toBe('99+')
    expect(badgeLabel(5000)).toBe('99+')
  })
})

describe('isSafeInternalPath', () => {
  it('follows a path inside the app', () => {
    for (const ok of ['/payslips', '/payslips/0199a000-0000-7000-8000-0000000000f1/0199a000-0000-7000-8000-0000000000e1', '/notifications?problem=1', '/a#b']) {
      expect(isSafeInternalPath(ok)).toBe(true)
    }
  })
  it('never follows anything that could leave the app, however it is written', () => {
    for (const bad of ['', 'payslips', 'https://evil.example', 'http://evil.example/x', '//evil.example', '///evil.example', '/\\evil.example', '\\\\evil.example', 'javascript:alert(1)', 'data:text/html,x', '/\u0009/evil.example', '/ok\nSet-Cookie: x=1']) {
      expect(isSafeInternalPath(bad), JSON.stringify(bad)).toBe(false)
    }
  })
})