// Values worked out from the stored records: statuses, histories, counts per day.
import { DAY, startOfDay } from './format.js'
import { createRandom, hash } from './random.js'
import { cropById } from './reference.js'

export const cropName = (id) => cropById[id]?.name ?? id
export const cropImage = (id) => cropById[id]?.image

// An active subscription ending within 30 days shows as "expiring".
export function subscriptionStatus(sub, now = Date.now()) {
  if (sub.status === 'active' && new Date(sub.end).getTime() - now < 30 * DAY) return 'expiring'
  return sub.status
}
export const daysLeft = (sub) => Math.max(0, Math.ceil((new Date(sub.end).getTime() - Date.now()) / DAY))

export function personLink(user) {
  if (!user) return '#'
  return `/admin/${user.role === 'buyer' ? 'buyers' : 'farmers'}/${user.id}`
}

// Recent sign-ins, worked out from the account (the API will store real ones).
export function loginHistory(user, count = 10) {
  const r = createRandom(hash(user.id))
  const ips = { android: '27.34', web: '106.78', ios: '49.36' }
  const out = []
  let t = new Date(user.lastLogin).getTime()
  const joined = new Date(user.joinedAt).getTime()
  for (let i = 0; i < count && t >= joined; i++) {
    const device = i === 0 && user.source !== 'admin' ? user.source : r.weighted([['android', 6], ['web', 3], ['ios', 1]])
    out.push({
      id: `${user.id}-login-${i}`,
      at: new Date(t).toISOString(),
      device: device === 'web' ? 'Web' : device === 'ios' ? 'iPhone' : 'Android App',
      app: device === 'web' ? r.pick(['Chrome', 'Chrome', 'Edge', 'Safari']) : `1.0.${r.int(9, 12)}`,
      ip: `${ips[device] ?? '27.34'}.${r.int(10, 250)}.${r.int(10, 250)}`,
      location: `${user.district}, MH`,
      status: r.chance(0.93) ? 'success' : 'failed',
    })
    t -= r.int(6, 90) * 3600000
  }
  return out
}

// Everything a farmer or buyer did, newest first.
export function activityFor(db, user) {
  const events = [{ at: user.joinedAt, kind: 'join', title: 'Registered', text: `Joined from ${user.source === 'admin' ? 'admin panel' : user.source === 'web' ? 'website' : 'mobile app'}` }]
  for (const login of loginHistory(user, 6)) {
    if (login.status === 'success') events.push({ at: login.at, kind: 'login', title: 'Login', text: `Logged in from ${login.device} (IP: ${login.ip})` })
  }
  for (const doc of user.documents) events.push({ at: doc.uploadedAt, kind: 'document', title: 'Uploaded document', text: doc.type })
  if (user.role === 'farmer') {
    for (const l of db.listings) if (l.farmerId === user.id) events.push({ at: l.createdAt, kind: 'listing', title: 'Added crop listing', text: `${cropName(l.crop)} – ${l.quantity} ${l.unit}`, link: `/admin/listings/${l.id}` })
  } else {
    for (const q of db.requirements) if (q.buyerId === user.id) events.push({ at: q.createdAt, kind: 'requirement', title: 'Posted requirement', text: `${cropName(q.crop)} (${q.quantity} ${q.unit})`, link: `/admin/requirements/${q.id}` })
  }
  const people = new Map(db.users.map((u) => [u.id, u]))
  for (const c of db.connections) {
    if (c.farmerId !== user.id && c.buyerId !== user.id) continue
    const other = people.get(user.role === 'farmer' ? c.buyerId : c.farmerId)
    const name = other?.company ?? other?.name ?? 'user'
    events.push({ at: c.createdAt, kind: 'connection', title: c.status === 'requested' ? 'Connection request' : 'Connected', text: `${c.status === 'requested' ? 'Request with' : 'Connected with'} ${user.role === 'farmer' ? 'buyer' : 'farmer'} – ${name}`, link: `/admin/connections/${c.id}` })
  }
  for (const t of db.transactions) {
    if (t.userId !== user.id) continue
    const plan = db.plans.find((p) => p.id === t.planId)
    events.push({ at: t.createdAt, kind: 'payment', title: t.status === 'successful' ? 'Plan purchased' : `Payment ${t.status}`, text: `${plan?.name ?? 'Plan'} (₹${t.amount})`, link: `/admin/transactions/${t.id}` })
  }
  for (const note of user.notes) events.push({ at: note.at, kind: 'note', title: 'Admin note', text: `${note.text} — ${note.by}` })
  return events.sort((a, b) => b.at.localeCompare(a.at))
}

// ---------- Counting helpers for charts ----------

// The last `days` days as [{ start, label }], oldest first.
export function dayBuckets(days, now = Date.now()) {
  const today = startOfDay(now)
  return Array.from({ length: days }, (_, i) => {
    const start = today - (days - 1 - i) * DAY
    return { start, label: new Date(start).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) }
  })
}

// Counts (or sums) records per day. `value` defaults to 1 per record.
export function perDay(records, days, field = 'createdAt', value = () => 1) {
  const buckets = dayBuckets(days)
  const first = buckets[0].start
  const out = new Array(days).fill(0)
  for (const record of records) {
    const t = new Date(record[field]).getTime()
    if (t < first) continue
    const i = Math.floor((t - first) / DAY)
    if (i >= 0 && i < days) out[i] += value(record)
  }
  return out
}

// Groups the last `days` days into `groups` equal spans (for 30/90 day charts).
export function perSpan(records, days, groups, field = 'createdAt', value = () => 1) {
  const daily = perDay(records, days, field, value)
  const size = days / groups
  const buckets = dayBuckets(days)
  return {
    labels: Array.from({ length: groups }, (_, g) => buckets[Math.min(days - 1, Math.round((g + 1) * size) - 1)].label),
    values: Array.from({ length: groups }, (_, g) => daily.slice(Math.round(g * size), Math.round((g + 1) * size)).reduce((a, b) => a + b, 0)),
  }
}

// Cumulative total per span (for "growth" charts).
export function cumulative(records, days, groups, field = 'createdAt') {
  const before = records.filter((r) => new Date(r[field]).getTime() < dayBuckets(days)[0].start).length
  const { labels, values } = perSpan(records, days, groups, field)
  let running = before
  return { labels, values: values.map((v) => (running += v)) }
}

export function within(records, days, field = 'createdAt', now = Date.now()) {
  const from = startOfDay(now) - (days - 1) * DAY
  return records.filter((r) => new Date(r[field]).getTime() >= from)
}

// Same length window just before the last `days` days (for "vs previous period").
export function previousWindow(records, days, field = 'createdAt', now = Date.now()) {
  const to = startOfDay(now) - (days - 1) * DAY
  const from = to - days * DAY
  return records.filter((r) => {
    const t = new Date(r[field]).getTime()
    return t >= from && t < to
  })
}

export function countBy(records, key) {
  const out = new Map()
  for (const record of records) {
    const k = typeof key === 'function' ? key(record) : record[key]
    out.set(k, (out.get(k) ?? 0) + 1)
  }
  return out
}

export function sumBy(records, key, value) {
  const out = new Map()
  for (const record of records) {
    const k = typeof key === 'function' ? key(record) : record[key]
    out.set(k, (out.get(k) ?? 0) + value(record))
  }
  return out
}

export const topEntries = (map, n = 5) => [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n)

// Number of date range presets used by filters: id → days (null = all time).
export const ranges = { today: 1, '7d': 7, '30d': 30, '90d': 90, month: null, all: null }
export const rangeLabels = { today: 'Today', '7d': 'Last 7 Days', '30d': 'Last 30 Days', '90d': 'Last 90 Days', month: 'This Month', all: 'All Time' }

export function inRange(value, range) {
  if (!range || range === 'all') return true
  const t = new Date(value).getTime()
  if (range === 'month') {
    const now = new Date()
    return t >= new Date(now.getFullYear(), now.getMonth(), 1).getTime()
  }
  return t >= startOfDay() - (ranges[range] - 1) * DAY
}
