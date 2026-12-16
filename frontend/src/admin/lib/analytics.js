// The Analytics screens read their numbers from the server (GET /api/admin/analytics/<screen>/?days=).
// See backend/analytics/stats.py and docs/Analytics-Module.md.
import { change, shortDate } from './format.js'

export const ANALYTICS_DAYS = [
  ['7', 'Last 7 Days'],
  ['30', 'Last 30 Days'],
  ['90', 'Last 90 Days'],
]

export const analyticsPath = (screen, days) => `/admin/analytics/${screen}/?days=${days}`

// "+12%" for a { current, previous } pair from the server (nothing when both are 0).
export const delta = (pair) => (pair?.current || pair?.previous ? change(pair.current, pair.previous) : null)

// Chart labels: the last day of each bucket (buckets are 1, 3 or 7 days; the last ends today).
export function bucketLabels(window) {
  if (!window) return []
  const today = new Date()
  return window.buckets.map((start) => {
    const end = new Date(`${start}T00:00:00`)
    end.setDate(end.getDate() + window.step - 1)
    return shortDate(end > today ? today : end)
  })
}

// Searches, listing views and active users are counted from the day tracking started.
// True when that day is inside the window, so the early part of the charts is empty.
export const partlyTracked = (data) => Boolean(data?.window) && (!data.trackingSince || data.trackingSince > data.window.start)

export const packLabel = (id) => ({ starter: 'Starter', standard: 'Standard', premium: 'Premium' })[id] ?? id
export const boostPlanLabel = (id) => ({ quick: 'Quick Boost', day: 'Day Boost', weekend: 'Weekend Boost' })[id] ?? id
