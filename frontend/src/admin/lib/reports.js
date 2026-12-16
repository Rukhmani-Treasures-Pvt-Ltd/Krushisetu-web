// Report definitions: the columns each report shows, how it can be grouped and what it adds up.
// Rows come from the server (GET /api/admin/reports/<source>/?range=, backend/analytics/reports.py);
// the report pages and the custom report builder group, chart and export them in the browser.
import { packLabel, boostPlanLabel } from './analytics.js'
import { confirmAction } from './confirm.js'
import { date, dateTime, titleCase } from './format.js'
import { creditReasonLabels, listingStatusLabels, requirementStatusLabels, roleLabel, unitLabel } from './live.js'
import { problem, refresh, send } from './server.js'
import { toast } from './toast.js'

export const reportPath = (source, range) => `/admin/reports/${source}/?range=${range}`
export const SAVED_PATH = '/admin/reports/saved/'

const month = (value) => new Date(value).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
const yesNo = (value) => (value ? 'Yes' : 'No')
const amount = (value, unit) => `${Number(value).toLocaleString('en-IN')} ${unitLabel(unit)}`

// A column: value(row) is what the table shows and the CSV gets; sort(row) orders it (default: value).
const col = (id, label, value, extra = {}) => ({ id, label, value, ...extra })
const dateCol = (id, label, field = id) => col(id, label, (r) => date(r[field]), { sort: (r) => r[field] ?? '' })
const numberCol = (id, label, field = id) => col(id, label, (r) => r[field] ?? '', { sort: (r) => r[field] ?? -1, number: true })
const moneyCol = (id, label, field = id) => col(id, label, (r) => r[field] ?? '', { sort: (r) => r[field] ?? -1, money: true })
const group = (id, label, value) => ({ id, label, value: (r) => value(r) || 'Not given' })
// Typed-in place names: "pune " and "Pune" are one group.
const place = (text) => titleCase(String(text ?? '').trim().toLowerCase())
const monthGroup = (label = 'Month') => ({ id: 'month', label, value: (r) => month(r.date), order: (r) => r.date })

const connectionStatus = { visible: 'Number visible', expired: 'Expired' }
const creditStatus = { paid: 'Paid', test: 'Test purchase', unlock: 'Number unlocked', staff: 'Changed by staff', refund: 'Pack refunded' }
const paymentStatus = { paid: 'Paid', test: 'Test payment', refunded: 'Refunded' }
const kindLabel = (kind) => ({ pack: 'Contact pack', boost: 'Boost' })[kind] ?? kind
const itemLabel = (r) => (r.kind === 'pack' ? `${packLabel(r.item)} pack` : boostPlanLabel(r.item))

export const sources = {
  users: {
    label: 'Users', noun: 'users',
    link: (r) => `/admin/${r.role}s/${r.id}`,
    status: (r) => titleCase(r.status),
    columns: [
      col('id', 'User ID', (r) => r.id, { sort: (r) => r.id }),
      col('name', 'Name', (r) => r.name),
      col('role', 'User Type', (r) => roleLabel(r.role)),
      col('phone', 'Mobile', (r) => r.phone),
      col('state', 'State', (r) => r.state),
      col('district', 'District', (r) => r.district),
      col('language', 'Language', (r) => r.language),
      numberCol('listings', 'Listings'),
      numberCol('unlocks', 'Numbers Unlocked', 'unlocks'),
      numberCol('credits', 'Credits Left', 'credits'),
      dateCol('joined', 'Joined', 'date'),
      col('lastLogin', 'Last Login', (r) => (r.lastLogin ? dateTime(r.lastLogin) : 'Never'), { sort: (r) => r.lastLogin ?? '' }),
      col('status', 'Status', (r) => titleCase(r.status)),
    ],
    groups: [
      group('role', 'User Type', (r) => roleLabel(r.role)),
      group('district', 'District', (r) => place(r.district)),
      group('state', 'State', (r) => r.state),
      group('language', 'Language', (r) => r.language),
      group('status', 'Status', (r) => titleCase(r.status)),
      monthGroup('Month Joined'),
    ],
  },
  crops: {
    label: 'Crop Listings', noun: 'listings',
    link: (r) => `/admin/listings/${r.id}`,
    status: (r) => listingStatusLabels[r.status] ?? titleCase(r.status),
    metric: { label: 'Views', value: (r) => r.views },
    columns: [
      col('id', 'Listing ID', (r) => r.id, { sort: (r) => r.id }),
      col('crop', 'Crop', (r) => r.crop),
      col('category', 'Category', (r) => r.category),
      col('farmer', 'Farmer', (r) => r.farmer),
      col('district', 'District', (r) => r.district),
      col('taluka', 'Taluka', (r) => r.taluka),
      col('quantity', 'Quantity', (r) => amount(r.quantity, r.unit), { sort: (r) => r.quantity }),
      moneyCol('price', 'Price (₹)'),
      col('priceUnit', 'Price Per', (r) => unitLabel(r.priceUnit ?? r.unit)),
      moneyCol('pricePerQuintal', 'Price (₹/quintal)'),
      col('grade', 'Grade', (r) => r.grade),
      numberCol('views', 'Views'),
      numberCol('saves', 'Saved'),
      numberCol('unlocks', 'Numbers Unlocked'),
      col('boosted', 'Boosted Now', (r) => yesNo(r.boosted)),
      dateCol('listed', 'Listed On', 'date'),
      col('status', 'Status', (r) => listingStatusLabels[r.status] ?? titleCase(r.status)),
    ],
    groups: [
      group('category', 'Category', (r) => r.category),
      group('crop', 'Crop', (r) => r.crop),
      group('district', 'District', (r) => place(r.district)),
      group('state', 'State', (r) => r.state),
      group('status', 'Status', (r) => listingStatusLabels[r.status] ?? r.status),
      group('grade', 'Grade', (r) => r.grade),
      monthGroup('Month Listed'),
    ],
  },
  requirements: {
    label: 'Buyer Requirements', noun: 'requirements',
    link: (r) => `/admin/requirements/${r.id}`,
    status: (r) => requirementStatusLabels[r.status] ?? titleCase(r.status),
    metric: { label: 'Offers', value: (r) => r.offers },
    columns: [
      col('id', 'Requirement ID', (r) => r.id, { sort: (r) => r.id }),
      col('crop', 'Crop', (r) => r.crop),
      col('category', 'Category', (r) => r.category),
      col('buyer', 'Buyer', (r) => r.buyer),
      col('quantity', 'Quantity', (r) => amount(r.quantity, r.unit), { sort: (r) => r.quantity }),
      moneyCol('price', 'Expected Price (₹/unit)'),
      col('district', 'District', (r) => r.district),
      dateCol('neededBy', 'Needed By'),
      numberCol('offers', 'Offers'),
      dateCol('posted', 'Posted On', 'date'),
      col('status', 'Status', (r) => requirementStatusLabels[r.status] ?? titleCase(r.status)),
    ],
    groups: [
      group('category', 'Category', (r) => r.category),
      group('crop', 'Crop', (r) => r.crop),
      group('district', 'District', (r) => place(r.district)),
      group('status', 'Status', (r) => requirementStatusLabels[r.status] ?? r.status),
      monthGroup('Month Posted'),
    ],
  },
  connections: {
    label: 'Connections', noun: 'numbers unlocked',
    link: (r) => (r.requirementId ? `/admin/requirements/${r.requirementId}` : r.listingId ? `/admin/listings/${r.listingId}` : '/admin/connections'),
    status: (r) => connectionStatus[r.status] ?? r.status,
    columns: [
      col('id', 'Unlock ID', (r) => r.id, { sort: (r) => r.id }),
      col('buyer', 'Buyer', (r) => r.buyer),
      col('farmer', 'Farmer', (r) => r.farmer),
      col('farmerDistrict', 'Farmer District', (r) => r.farmerDistrict),
      col('crop', 'Crop', (r) => r.crop),
      col('category', 'Category', (r) => r.category),
      col('source', 'Unlocked From', (r) => (r.source === 'offer' ? 'Offer on a requirement' : 'Crop listing')),
      dateCol('unlocked', 'Unlocked On', 'date'),
      dateCol('expiresAt', 'Visible Until'),
      col('status', 'Status', (r) => connectionStatus[r.status] ?? r.status),
    ],
    groups: [
      group('category', 'Category', (r) => r.category),
      group('crop', 'Crop', (r) => r.crop),
      group('farmerDistrict', 'Farmer District', (r) => place(r.farmerDistrict)),
      group('source', 'Unlocked From', (r) => (r.source === 'offer' ? 'Offer on a requirement' : 'Crop listing')),
      group('buyer', 'Buyer', (r) => r.buyer),
      group('status', 'Status', (r) => connectionStatus[r.status]),
      monthGroup(),
    ],
  },
  credits: {
    label: 'Credit History', noun: 'credit changes',
    link: () => '/admin/transactions',
    status: (r) => creditStatus[r.status] ?? r.status,
    metric: { label: 'Net Credits', value: (r) => r.change },
    columns: [
      col('id', 'Entry ID', (r) => r.id, { sort: (r) => r.id }),
      col('buyer', 'Buyer', (r) => r.buyer),
      col('reason', 'Reason', (r) => creditReasonLabels[r.reason] ?? r.reason),
      numberCol('change', 'Change'),
      numberCol('balance', 'Balance After'),
      col('pack', 'Pack', (r) => (r.pack ? packLabel(r.pack) : '')),
      moneyCol('amount', 'Amount Paid (₹)'),
      col('testMode', 'Test', (r) => yesNo(r.testMode)),
      col('by', 'Changed By', (r) => r.by),
      col('note', 'Note', (r) => r.note),
      col('date', 'Date & Time', (r) => dateTime(r.date), { sort: (r) => r.date }),
      col('status', 'Status', (r) => creditStatus[r.status] ?? r.status),
    ],
    groups: [
      group('reason', 'Reason', (r) => creditReasonLabels[r.reason] ?? r.reason),
      group('buyer', 'Buyer', (r) => r.buyer),
      group('pack', 'Pack', (r) => (r.pack ? packLabel(r.pack) : 'No pack')),
      monthGroup(),
    ],
  },
  // Payments where money changed hands (packs and boosts), refunded ones included. Test payments add nothing.
  revenue: {
    label: 'Revenue', noun: 'payments',
    link: (r) => `/admin/payments/${r.id}`,
    status: (r) => paymentStatus[r.status] ?? r.status,
    metric: { label: 'Net Revenue', value: (r) => (r.testMode ? 0 : r.net), money: true },
    columns: [
      col('id', 'Payment', (r) => r.id, { sort: (r) => r.id }),
      col('payer', 'Paid By', (r) => r.payer),
      col('role', 'User Type', (r) => roleLabel(r.role)),
      col('district', 'District', (r) => r.district),
      col('kind', 'Type', (r) => kindLabel(r.kind)),
      col('item', 'Item', itemLabel),
      col('crop', 'Listing', (r) => r.crop),
      moneyCol('amount', 'Amount (₹)'),
      moneyCol('refunded', 'Refunded (₹)'),
      moneyCol('net', 'Net (₹)'),
      col('testMode', 'Test', (r) => yesNo(r.testMode)),
      col('paymentId', 'Gateway Payment ID', (r) => r.paymentId),
      col('date', 'Paid At', (r) => dateTime(r.date), { sort: (r) => r.date }),
      col('status', 'Status', (r) => paymentStatus[r.status] ?? r.status),
    ],
    groups: [
      group('kind', 'Type', (r) => kindLabel(r.kind)),
      group('item', 'Item', itemLabel),
      group('role', 'User Type', (r) => roleLabel(r.role)),
      group('district', 'District', (r) => place(r.district)),
      group('status', 'Status', (r) => paymentStatus[r.status]),
      monthGroup(),
    ],
  },
  boosts: {
    label: 'Boosts', noun: 'boosts',
    link: (r) => `/admin/listings/${r.listingId}`,
    status: (r) => titleCase(r.status),
    metric: { label: 'Hours', value: (r) => r.hours },
    columns: [
      col('id', 'Boost ID', (r) => r.id, { sort: (r) => r.id }),
      col('crop', 'Listing', (r) => r.crop),
      col('category', 'Category', (r) => r.category),
      col('farmer', 'Farmer', (r) => r.farmer),
      col('district', 'District', (r) => r.district),
      col('plan', 'Plan', (r) => boostPlanLabel(r.plan)),
      numberCol('hours', 'Hours'),
      numberCol('shown', 'Shown'),
      numberCol('opened', 'Opened'),
      col('clickRate', 'Click Rate', (r) => (r.clickRate === null ? '' : `${(r.clickRate * 100).toFixed(1)}%`), { sort: (r) => r.clickRate ?? -1 }),
      numberCol('views', 'Views'),
      dateCol('started', 'Started', 'date'),
      dateCol('endsAt', 'Ends'),
      col('status', 'Status', (r) => titleCase(r.status)),
    ],
    groups: [
      group('plan', 'Plan', (r) => boostPlanLabel(r.plan)),
      group('category', 'Category', (r) => r.category),
      group('district', 'District', (r) => place(r.district)),
      group('status', 'Status', (r) => titleCase(r.status)),
      monthGroup(),
    ],
  },
}

export const reportInfo = {
  users: ['User Reports', 'Farmers and buyers: where they are, when they joined and what they did.'],
  crops: ['Crop Reports', 'Crop listings by category, district, grade and status.'],
  requirements: ['Requirement Reports', 'Buyer demand by crop and district, with farmer offers.'],
  connections: ['Connection Reports', 'Farmer numbers unlocked by buyers.'],
  credits: ['Credit History', 'Every contact credit added, used or changed by staff.'],
  revenue: ['Revenue Reports', 'Payments for contact packs and boosts, less refunds.'],
  boosts: ['Boost Reports', 'Listing boosts with how often they were shown and opened.'],
}

// Rows grouped by one field: [{ key, count, total }], largest first (or in time order for months).
export function groupRows(rows, by, metric) {
  const map = new Map()
  for (const row of rows) {
    const key = by.value(row)
    const entry = map.get(key) ?? { key, count: 0, total: 0, order: by.order?.(row) ?? '' }
    entry.count += 1
    entry.total += metric ? (metric.value(row) ?? 0) : 0
    if (by.order && by.order(row) < entry.order) entry.order = by.order(row)
    map.set(key, entry)
  }
  const list = [...map.values()]
  return by.order ? list.sort((a, b) => a.order.localeCompare(b.order)) : list.sort((a, b) => (metric ? b.total - a.total : b.count - a.count))
}

// Saves a report for every staff member (name asked in a dialog). Returns the saved report or null.
export async function saveReport({ kind, source, config }) {
  const name = await confirmAction({ title: 'Save report', text: 'Saved reports are listed on the Reports overview for all staff.', confirmLabel: 'Save', reason: 'Report name' })
  if (name === false) return null
  if (!name.trim()) {
    toast('Enter a name to save the report', 'error')
    return null
  }
  try {
    const saved = await send(SAVED_PATH, { name: name.trim(), kind, source, config })
    refresh(SAVED_PATH)
    toast(`Saved “${saved.name}”`)
    return saved
  } catch (error) {
    toast(problem(error), 'error')
    return null
  }
}

export async function updateReport(report, config) {
  try {
    await send(`${SAVED_PATH}${report.id}/`, { config }, 'PATCH')
    refresh(SAVED_PATH)
    toast(`Updated “${report.name}”`)
  } catch (error) {
    toast(problem(error), 'error')
  }
}

export async function deleteReport(report) {
  const ok = await confirmAction({ title: `Delete “${report.name}”?`, text: 'It is removed for all staff.', danger: true, confirmLabel: 'Delete' })
  if (ok === false) return
  try {
    await send(`${SAVED_PATH}${report.id}/`, undefined, 'DELETE')
    refresh(SAVED_PATH)
    toast('Report deleted')
  } catch (error) {
    toast(problem(error), 'error')
  }
}

// Link that opens a saved report with its period and grouping.
export function savedReportLink(report) {
  if (report.kind === 'custom') return `/admin/reports/custom?report=${report.id}`
  const params = new URLSearchParams()
  if (report.config.range && report.config.range !== '30d') params.set('range', report.config.range)
  if (report.config.group) params.set('group', report.config.group)
  return `/admin/reports/${report.source}${params.size ? `?${params}` : ''}`
}
