import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UserRecord } from '../auth/auth.repository.js'
import { ORG_A, ORG_B, createHarness, makeUser, nextId } from '../test/harness.js'

let ann: UserRecord, ben: UserRecord, hr: UserRecord, otherOrg: UserRecord
let h: ReturnType<typeof createHarness>
const RUN_OCT = nextId()
const RUN_NOV = nextId()
const EMP_ANN = nextId()

const as = async (who: UserRecord) => ({ Authorization: await h.bearer(who) })
const get = async (path: string, who: UserRecord) => request(h.app).get(path).set(await as(who))
const post = async (path: string, who: UserRecord) => request(h.app).post(path).set(await as(who))

let tick = 0
// Puts a notification straight into the in-memory store, as the finalizing of a run would
function notify(user: UserRecord, period: string, runId: string, options: { read?: boolean; employeeId?: string } = {}) {
  tick++
  const id = nextId()
  h.notifications.push({
    id, organizationId: user.organizationId, userId: user.id, kind: 'PAYSLIP_READY', period, runId, employeeId: options.employeeId ?? EMP_ANN,
    readAt: options.read ? '2026-11-03T08:00:00.000Z' : null, createdAt: new Date(Date.UTC(2026, 10, 2, 7, 0, tick)).toISOString(),
  })
  return id
}

beforeEach(() => {
  ann = makeUser(ORG_A, 'EMPLOYEE', 'ann@a.example')
  ben = makeUser(ORG_A, 'EMPLOYEE', 'ben@a.example')
  hr = makeUser(ORG_A, 'HR_OFFICER', 'hr@a.example')
  otherOrg = makeUser(ORG_B, 'EMPLOYEE', 'x@b.example')
  h = createHarness([ann, ben, hr, otherOrg])
  tick = 0
})

describe('listing notifications', () => {
  it('gives a person their own, newest first, in words with a link, and how many are unread', async () => {
    const oct = notify(ann, '2026-10', RUN_OCT, { read: true })
    const nov = notify(ann, '2026-11', RUN_NOV)
    const res = await get('/notifications', ann)
    expect(res.status).toBe(200)
    expect(res.body.unreadCount).toBe(1)
    expect(res.body.notifications.map((n: { id: string }) => n.id)).toEqual([nov, oct])
    expect(res.body.notifications[0]).toMatchObject({
      kind: 'PAYSLIP_READY', title: 'Your payslip for November 2026 is ready', href: `/payslips/${RUN_NOV}/${EMP_ANN}`, readAt: null,
    })
    expect(res.body.notifications[1].readAt).toBe('2026-11-03T08:00:00.000Z')
  })

  it('has exactly the fields a screen needs, and never an amount', async () => {
    notify(ann, '2026-10', RUN_OCT)
    const [n] = (await get('/notifications', ann)).body.notifications
    expect(Object.keys(n).sort()).toEqual(['body', 'createdAt', 'href', 'id', 'kind', 'readAt', 'title'])
    // The words and the link say nothing about money (the timestamps have decimals, so only the text is checked)
    expect(`${n.title} ${n.body} ${n.href}`).not.toMatch(/KES|\d+\.\d{2}/)
  })

  it('shows nobody anyone else\'s, in their organization or another', async () => {
    notify(ann, '2026-10', RUN_OCT)
    notify(otherOrg, '2026-10', RUN_OCT)
    expect((await get('/notifications', ben)).body).toEqual({ notifications: [], unreadCount: 0 })
    expect((await get('/notifications', hr)).body).toEqual({ notifications: [], unreadCount: 0 })
    expect((await get('/notifications', otherOrg)).body.notifications).toHaveLength(1)
    expect((await get('/notifications', ann)).body.notifications).toHaveLength(1)
  })

  it('lists the newest 50 but counts every unread one', async () => {
    for (let i = 0; i < 60; i++) notify(ann, '2026-10', RUN_OCT)
    const res = await get('/notifications', ann)
    expect(res.body.notifications).toHaveLength(50)
    expect(res.body.unreadCount).toBe(60)
  })

  it('is just empty for a person with none', async () => {
    expect((await get('/notifications', ann)).body).toEqual({ notifications: [], unreadCount: 0 })
  })
})

describe('the unread count', () => {
  it('counts only the unread, and only the person\'s own', async () => {
    notify(ann, '2026-09', RUN_OCT, { read: true })
    notify(ann, '2026-10', RUN_OCT)
    notify(ann, '2026-11', RUN_NOV)
    notify(ben, '2026-11', RUN_NOV)
    expect((await get('/notifications/unread-count', ann)).body).toEqual({ unreadCount: 2 })
    expect((await get('/notifications/unread-count', ben)).body).toEqual({ unreadCount: 1 })
    expect((await get('/notifications/unread-count', hr)).body).toEqual({ unreadCount: 0 })
  })
})

describe('marking one read', () => {
  it('marks it read, and the unread count goes down', async () => {
    const id = notify(ann, '2026-10', RUN_OCT)
    notify(ann, '2026-11', RUN_NOV)
    const res = await post(`/notifications/${id}/read`, ann)
    expect(res.status).toBe(200)
    expect(res.body.notification).toMatchObject({ id, title: 'Your payslip for October 2026 is ready', href: `/payslips/${RUN_OCT}/${EMP_ANN}` })
    expect(res.body.notification.readAt).toEqual(expect.any(String))
    expect((await get('/notifications/unread-count', ann)).body.unreadCount).toBe(1)
  })

  it('does nothing the second time: it keeps the first read time', async () => {
    const id = notify(ann, '2026-10', RUN_OCT)
    const first = (await post(`/notifications/${id}/read`, ann)).body.notification.readAt
    const second = await post(`/notifications/${id}/read`, ann)
    expect(second.status).toBe(200)
    expect(second.body.notification.readAt).toBe(first)
  })

  it('treats someone else\'s notification exactly like one that does not exist', async () => {
    const id = notify(ann, '2026-10', RUN_OCT)
    const others = await post(`/notifications/${id}/read`, ben)
    const nothing = await post(`/notifications/${nextId()}/read`, ben)
    expect(others.status).toBe(404)
    expect(others.body).toEqual(nothing.body)
    // ...and it was not marked
    expect((await get('/notifications/unread-count', ann)).body.unreadCount).toBe(1)
  })

  it('does not cross organizations, and says "not found" for something that is not an id', async () => {
    const id = notify(ann, '2026-10', RUN_OCT)
    expect((await post(`/notifications/${id}/read`, otherOrg)).status).toBe(404)
    expect((await post('/notifications/nope/read', ann)).status).toBe(404)
  })
})

describe('marking all read', () => {
  it('marks all of a person\'s own and leaves everyone else\'s', async () => {
    notify(ann, '2026-10', RUN_OCT)
    notify(ann, '2026-11', RUN_NOV)
    notify(ann, '2026-09', RUN_OCT, { read: true })
    notify(ben, '2026-11', RUN_NOV)
    notify(otherOrg, '2026-11', RUN_NOV)
    const res = await post('/notifications/read-all', ann)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ marked: 2 })
    expect((await get('/notifications/unread-count', ann)).body.unreadCount).toBe(0)
    expect((await get('/notifications/unread-count', ben)).body.unreadCount).toBe(1)
    expect((await get('/notifications/unread-count', otherOrg)).body.unreadCount).toBe(1)
  })

  it('marks none the second time', async () => {
    notify(ann, '2026-10', RUN_OCT)
    await post('/notifications/read-all', ann)
    expect((await post('/notifications/read-all', ann)).body).toEqual({ marked: 0 })
  })
})

describe('being signed in', () => {
  it('is needed for everything', async () => {
    expect((await request(h.app).get('/notifications')).status).toBe(401)
    expect((await request(h.app).get('/notifications/unread-count')).status).toBe(401)
    expect((await request(h.app).post('/notifications/read-all')).status).toBe(401)
    expect((await request(h.app).post(`/notifications/${nextId()}/read`)).status).toBe(401)
  })
})