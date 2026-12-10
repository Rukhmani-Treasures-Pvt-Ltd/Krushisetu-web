// Number, money and date formatting for the admin panel (Indian conventions).

const number = new Intl.NumberFormat('en-IN')
const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 })

export const fmt = (value) => number.format(Math.round(value ?? 0))

export const inr = (value) => `₹${number.format(Math.round(value ?? 0))}`

// ₹36.8L / ₹1.2Cr for big totals, full digits below a lakh.
export function inrShort(value) {
  const v = Math.round(value ?? 0)
  if (v >= 1e7) return `₹${(v / 1e7).toFixed(2).replace(/\.?0+$/, '')}Cr`
  if (v >= 1e5) return `₹${(v / 1e5).toFixed(2).replace(/\.?0+$/, '')}L`
  return inr(v)
}

export const compactNumber = (value) => compact.format(value ?? 0)

export const percent = (part, whole, digits = 1) => (whole ? `${((part / whole) * 100).toFixed(digits)}%` : '0%')

export function date(value) {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function shortDate(value) {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

export function dateTime(value) {
  if (!value) return '—'
  const d = new Date(value)
  return `${date(d)}, ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}`
}

export function time(value) {
  return new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
}

export const DAY = 86400000

export function startOfDay(value = Date.now()) {
  const d = new Date(value)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export const isToday = (value) => value && startOfDay(value) === startOfDay()

export function daysBetween(from, to) {
  return Math.round((startOfDay(to) - startOfDay(from)) / DAY)
}

// Change between two counts as "+12.4%" (null when there is nothing to compare with).
export function change(current, previous) {
  if (!previous) return current ? null : 0
  return ((current - previous) / previous) * 100
}

export const titleCase = (text) => String(text ?? '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

export const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')

// Date range presets for list filters: id → days (null = no day count).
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

// A stable number from a string (e.g. to pick an avatar colour for a name).
export function hash(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}
