// Shared numbers for the dashboard, analytics and reports.
import { cropName, loginHistory, subscriptionStatus } from './derive.js'
import { DAY, startOfDay } from './format.js'

const loginCache = new WeakMap()

// Every successful sign-in of every farmer and buyer: [{ at, role, userId }]
export function loginEvents(db) {
  if (!loginCache.has(db.users)) {
    const out = []
    for (const user of db.users) {
      for (const login of loginHistory(user, 12)) if (login.status === 'success') out.push({ at: login.at, role: user.role, userId: user.id })
    }
    loginCache.set(db.users, out)
  }
  return loginCache.get(db.users)
}

// Records whose date falls on the day `daysAgo` days before today.
export function onDay(records, field, daysAgo = 0) {
  const start = startOfDay() - daysAgo * DAY
  return records.filter((r) => {
    const t = new Date(r[field]).getTime()
    return t >= start && t < start + DAY
  })
}

export const distinct = (records, key) => new Set(records.map((r) => r[key])).size

export const isPaid = (t) => t.status === 'successful' || t.status === 'refunded'
export const revenueOf = (records) => records.filter((t) => t.status === 'successful').reduce((sum, t) => sum + t.amount, 0)

export function activeSubscriptions(db) {
  return db.subscriptions.filter((s) => ['active', 'expiring'].includes(subscriptionStatus(s)))
}

export function pendingActions(db) {
  const in7 = Date.now() + 7 * DAY
  return [
    { label: 'Unverified Farmers', count: db.users.filter((u) => u.role === 'farmer' && !u.verified && u.status !== 'blocked').length, to: '/admin/farmers?verified=no' },
    { label: 'Unverified Buyers', count: db.users.filter((u) => u.role === 'buyer' && !u.verified && u.status !== 'blocked').length, to: '/admin/buyers?verified=no' },
    { label: 'Crop Listings for Review', count: db.listings.filter((l) => l.status === 'pending').length, to: '/admin/listings/verification' },
    { label: 'Buyer Requirements Open', count: db.requirements.filter((q) => q.status === 'open').length, to: '/admin/requirements?status=open' },
    { label: 'Subscriptions Expiring (7 days)', count: db.subscriptions.filter((s) => s.status === 'active' && new Date(s.end).getTime() < in7).length, to: '/admin/subscriptions?tab=expiring&days=7' },
    { label: 'Payments to Verify', count: db.transactions.filter((t) => t.status === 'pending' && t.review).length, to: '/admin/transactions/verification' },
    { label: 'Support Tickets (Open)', count: db.tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length, to: '/admin/support' },
  ]
}

// Latest events across the platform for the "Recent Activity" feed.
export function recentActivity(db, count = 6) {
  const people = new Map(db.users.map((u) => [u.id, u]))
  const plan = (id) => db.plans.find((p) => p.id === id)?.name ?? 'Plan'
  const events = [
    ...db.users.slice(-8).map((u) => ({ at: u.joinedAt, kind: 'join', title: `New ${u.role} registration`, text: `${u.name} (${u.district})`, link: `/admin/${u.role}s/${u.id}` })),
    ...db.listings.slice(-8).map((l) => ({ at: l.createdAt, kind: 'listing', title: 'New crop listing', text: `${cropName(l.crop)} – ${l.quantity} ${l.unit} (${l.district})`, link: `/admin/listings/${l.id}` })),
    ...db.transactions.filter((t) => t.status === 'successful').slice(-8).map((t) => ({ at: t.createdAt, kind: 'payment', title: 'Plan purchased', text: `${plan(t.planId)} (${people.get(t.userId)?.role ?? 'user'})`, link: `/admin/transactions/${t.id}` })),
    ...db.connections.slice(-8).map((c) => ({ at: c.createdAt, kind: 'connection', title: 'Connection created', text: `${people.get(c.buyerId)?.company ?? 'Buyer'} ↔ ${people.get(c.farmerId)?.name ?? 'Farmer'}`, link: `/admin/connections/${c.id}` })),
  ]
  return events.sort((a, b) => b.at.localeCompare(a.at)).slice(0, count)
}
