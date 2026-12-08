// Report definitions: what each report lists, how it can be grouped, and what it sums.
// The report pages and the custom report builder are both driven by these.
import { confirmAction } from './confirm.js'
import { insertRecord, nextId } from './db.js'
import { cropById } from './reference.js'
import { toast } from './toast.js'
import { subscriptionStatus } from './derive.js'
import { date, dateTime, titleCase } from './format.js'

const month = (value) => new Date(value).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
const yesNo = (value) => (value ? 'Yes' : 'No')

function lookups(db) {
  const users = new Map(db.users.map((u) => [u.id, u]))
  const plans = new Map(db.plans.map((p) => [p.id, p]))
  return {
    user: (id) => users.get(id),
    name: (id) => users.get(id)?.name ?? 'Deleted user',
    party: (id) => users.get(id)?.company ?? users.get(id)?.name ?? 'Deleted user',
    plan: (id) => plans.get(id)?.name ?? titleCase(id),
    crop: (id) => cropById[id]?.name ?? id,
  }
}

// Each source: rows(db), dateField, columns [{ id, label, value(row) }], groups [{ id, label, value(row) }], metric.
export function sources(db) {
  const l = lookups(db)
  const subscriptionsSource = {
    label: 'Subscriptions',
    noun: 'subscriptions',
    rows: () => db.subscriptions,
    dateField: 'start',
    link: (s) => `/admin/subscriptions/${s.id}`,
    metric: { label: 'Amount', value: (s) => s.amount, money: true },
    columns: [
      { id: 'id', label: 'Subscription ID', value: (s) => s.id },
      { id: 'user', label: 'User', value: (s) => l.name(s.userId) },
      { id: 'role', label: 'User Type', value: (s) => titleCase(l.user(s.userId)?.role ?? '') },
      { id: 'plan', label: 'Plan', value: (s) => l.plan(s.planId) },
      { id: 'start', label: 'Start Date', value: (s) => date(s.start) },
      { id: 'end', label: 'End Date', value: (s) => date(s.end) },
      { id: 'amount', label: 'Amount (₹)', value: (s) => s.amount },
      { id: 'autoRenew', label: 'Auto Renew', value: (s) => yesNo(s.autoRenew) },
      { id: 'renewal', label: 'Renewal', value: (s) => yesNo(s.renewedFrom) },
      { id: 'status', label: 'Status', value: (s) => titleCase(subscriptionStatus(s)) },
    ],
    groups: [
      { id: 'plan', label: 'Plan', value: (s) => l.plan(s.planId) },
      { id: 'status', label: 'Status', value: (s) => titleCase(subscriptionStatus(s)) },
      { id: 'role', label: 'User Type', value: (s) => titleCase(l.user(s.userId)?.role ?? 'Deleted') },
      { id: 'month', label: 'Month', value: (s) => month(s.start), order: (s) => s.start },
    ],
  }
  const txnColumns = [
    { id: 'id', label: 'Transaction ID', value: (t) => t.id },
    { id: 'user', label: 'User', value: (t) => l.name(t.userId) },
    { id: 'role', label: 'User Type', value: (t) => titleCase(l.user(t.userId)?.role ?? '') },
    { id: 'plan', label: 'Plan', value: (t) => l.plan(t.planId) },
    { id: 'amount', label: 'Amount (₹)', value: (t) => t.amount },
    { id: 'method', label: 'Method', value: (t) => t.method },
    { id: 'reference', label: 'Reference', value: (t) => t.gatewayRef },
    { id: 'date', label: 'Date & Time', value: (t) => dateTime(t.createdAt) },
    { id: 'status', label: 'Status', value: (t) => titleCase(t.status) },
  ]
  const txnGroups = [
    { id: 'month', label: 'Month', value: (t) => month(t.createdAt), order: (t) => t.createdAt },
    { id: 'plan', label: 'Plan', value: (t) => l.plan(t.planId) },
    { id: 'method', label: 'Payment Method', value: (t) => t.method },
    { id: 'role', label: 'User Type', value: (t) => titleCase(l.user(t.userId)?.role ?? 'Deleted') },
  ]
  return {
    users: {
      label: 'Users',
      noun: 'users',
      rows: () => db.users,
      dateField: 'joinedAt',
      link: (u) => `/admin/${u.role}s/${u.id}`,
      columns: [
        { id: 'id', label: 'User ID', value: (u) => u.id },
        { id: 'name', label: 'Name', value: (u) => u.name },
        { id: 'role', label: 'User Type', value: (u) => titleCase(u.role) },
        { id: 'phone', label: 'Mobile', value: (u) => u.phone },
        { id: 'email', label: 'Email', value: (u) => u.email },
        { id: 'company', label: 'Company', value: (u) => u.company ?? '' },
        { id: 'district', label: 'District', value: (u) => u.district },
        { id: 'taluka', label: 'Taluka', value: (u) => u.taluka },
        { id: 'plan', label: 'Plan', value: (u) => l.plan(u.planId) },
        { id: 'verified', label: 'Verified', value: (u) => yesNo(u.verified) },
        { id: 'source', label: 'Source', value: (u) => titleCase(u.source) },
        { id: 'language', label: 'Language', value: (u) => u.language },
        { id: 'joined', label: 'Joined', value: (u) => date(u.joinedAt) },
        { id: 'lastLogin', label: 'Last Login', value: (u) => dateTime(u.lastLogin) },
        { id: 'status', label: 'Status', value: (u) => titleCase(u.status) },
      ],
      groups: [
        { id: 'role', label: 'User Type', value: (u) => titleCase(u.role) },
        { id: 'district', label: 'District', value: (u) => u.district },
        { id: 'status', label: 'Status', value: (u) => titleCase(u.status) },
        { id: 'plan', label: 'Plan', value: (u) => l.plan(u.planId) },
        { id: 'source', label: 'Source', value: (u) => titleCase(u.source) },
        { id: 'language', label: 'Language', value: (u) => u.language },
        { id: 'month', label: 'Month Joined', value: (u) => month(u.joinedAt), order: (u) => u.joinedAt },
      ],
    },
    crops: {
      label: 'Crop Listings',
      noun: 'listings',
      rows: () => db.listings,
      dateField: 'createdAt',
      link: (x) => `/admin/listings/${x.id}`,
      metric: { label: 'Quantity (Ton eq.)', value: (x) => (x.unit === 'Quintal' ? x.quantity / 10 : x.quantity) },
      columns: [
        { id: 'id', label: 'Listing ID', value: (x) => x.id },
        { id: 'crop', label: 'Crop', value: (x) => l.crop(x.crop) },
        { id: 'variety', label: 'Variety', value: (x) => x.variety },
        { id: 'category', label: 'Category', value: (x) => x.category },
        { id: 'farmer', label: 'Farmer', value: (x) => l.name(x.farmerId) },
        { id: 'district', label: 'District', value: (x) => x.district },
        { id: 'quantity', label: 'Quantity', value: (x) => `${x.quantity} ${x.unit}` },
        { id: 'price', label: 'Price (₹/unit)', value: (x) => x.price },
        { id: 'grade', label: 'Grade', value: (x) => x.grade },
        { id: 'views', label: 'Views', value: (x) => x.views },
        { id: 'inquiries', label: 'Inquiries', value: (x) => x.inquiries },
        { id: 'created', label: 'Listed On', value: (x) => date(x.createdAt) },
        { id: 'status', label: 'Status', value: (x) => titleCase(x.status) },
      ],
      groups: [
        { id: 'crop', label: 'Crop', value: (x) => l.crop(x.crop) },
        { id: 'category', label: 'Category', value: (x) => x.category },
        { id: 'district', label: 'District', value: (x) => x.district },
        { id: 'status', label: 'Status', value: (x) => titleCase(x.status) },
        { id: 'grade', label: 'Grade', value: (x) => x.grade },
      ],
    },
    requirements: {
      label: 'Buyer Requirements',
      noun: 'requirements',
      rows: () => db.requirements,
      dateField: 'createdAt',
      link: (q) => `/admin/requirements/${q.id}`,
      metric: { label: 'Est. Value', value: (q) => q.quantity * q.price, money: true },
      columns: [
        { id: 'id', label: 'Requirement ID', value: (q) => q.id },
        { id: 'buyer', label: 'Buyer', value: (q) => l.party(q.buyerId) },
        { id: 'crop', label: 'Crop', value: (q) => l.crop(q.crop) },
        { id: 'quantity', label: 'Quantity', value: (q) => `${q.quantity} ${q.unit}` },
        { id: 'price', label: 'Expected Price (₹)', value: (q) => q.price },
        { id: 'district', label: 'District', value: (q) => q.district },
        { id: 'requiredBy', label: 'Required By', value: (q) => date(q.requiredBy) },
        { id: 'responses', label: 'Responses', value: (q) => q.responses.length },
        { id: 'priority', label: 'High Priority', value: (q) => yesNo(q.priority) },
        { id: 'created', label: 'Posted On', value: (q) => date(q.createdAt) },
        { id: 'status', label: 'Status', value: (q) => titleCase(q.status) },
      ],
      groups: [
        { id: 'crop', label: 'Crop', value: (q) => l.crop(q.crop) },
        { id: 'district', label: 'District', value: (q) => q.district },
        { id: 'status', label: 'Status', value: (q) => titleCase(q.status) },
        { id: 'type', label: 'Purchase Type', value: (q) => q.purchaseType },
      ],
    },
    connections: {
      label: 'Connections',
      noun: 'connections',
      rows: () => db.connections,
      dateField: 'createdAt',
      link: (c) => `/admin/connections/${c.id}`,
      metric: { label: 'Deal Value', value: (c) => c.quantity * c.price, money: true },
      columns: [
        { id: 'id', label: 'Connection ID', value: (c) => c.id },
        { id: 'farmer', label: 'Farmer', value: (c) => l.name(c.farmerId) },
        { id: 'buyer', label: 'Buyer', value: (c) => l.party(c.buyerId) },
        { id: 'crop', label: 'Crop', value: (c) => l.crop(c.crop) },
        { id: 'quantity', label: 'Quantity', value: (c) => `${c.quantity} ${c.unit}` },
        { id: 'price', label: 'Price (₹/unit)', value: (c) => c.price },
        { id: 'type', label: 'Type', value: (c) => titleCase(c.type) },
        { id: 'stage', label: 'Stage', value: (c) => c.stage },
        { id: 'created', label: 'Connected On', value: (c) => date(c.createdAt) },
        { id: 'status', label: 'Status', value: (c) => titleCase(c.status) },
      ],
      groups: [
        { id: 'status', label: 'Status', value: (c) => titleCase(c.status) },
        { id: 'crop', label: 'Crop', value: (c) => l.crop(c.crop) },
        { id: 'type', label: 'Type', value: (c) => titleCase(c.type) },
        { id: 'district', label: 'Farmer District', value: (c) => l.user(c.farmerId)?.district ?? 'Unknown' },
      ],
    },
    transactions: {
      label: 'Transactions',
      noun: 'transactions',
      rows: () => db.transactions,
      dateField: 'createdAt',
      link: (t) => `/admin/transactions/${t.id}`,
      metric: { label: 'Amount', value: (t) => t.amount, money: true },
      columns: txnColumns,
      groups: [{ id: 'status', label: 'Status', value: (t) => titleCase(t.status) }, ...txnGroups],
    },
    revenue: {
      label: 'Revenue',
      noun: 'payments',
      rows: () => db.transactions.filter((t) => t.status === 'successful'),
      dateField: 'createdAt',
      link: (t) => `/admin/transactions/${t.id}`,
      metric: { label: 'Revenue', value: (t) => t.amount, money: true },
      columns: txnColumns.filter((c) => c.id !== 'status'),
      groups: txnGroups,
    },
    subscriptions: subscriptionsSource,
  }
}

export const reportInfo = {
  users: ['User Reports', 'Registrations, verification and activity of farmers and buyers.'],
  crops: ['Crop Reports', 'Crop listings by crop, district, grade and status.'],
  transactions: ['Transaction Reports', 'Every payment with method and status.'],
  revenue: ['Revenue Reports', 'Successful payments by month, plan and method.'],
  subscriptions: ['Subscription Reports', 'Plan purchases, renewals and expiries.'],
  connections: ['Connection Reports', 'Farmer–buyer connections and deal value.'],
  requirements: ['Requirement Reports', 'Buyer demand by crop and district.'],
}

// Seeded saved reports store a label ("Last 30 Days"); new ones store the range id.
export const rangeIdFromLabel = { Today: 'today', 'Last 7 Days': '7d', 'Last 30 Days': '30d', 'Last 90 Days': '90d', 'This Month': 'month', 'All Time': 'all' }

// Rows grouped by one field: [{ key, count, total }], largest first (or in time order for months).
export function groupRows(rows, group, metric) {
  const map = new Map()
  for (const row of rows) {
    const key = group.value(row)
    const entry = map.get(key) ?? { key, count: 0, total: 0, order: group.order?.(row) ?? '' }
    entry.count += 1
    entry.total += metric ? metric.value(row) : 0
    if (group.order && group.order(row) < entry.order) entry.order = group.order(row)
    map.set(key, entry)
  }
  const list = [...map.values()]
  return group.order ? list.sort((a, b) => a.order.localeCompare(b.order)) : list.sort((a, b) => (metric ? b.total - a.total : b.count - a.count))
}

export async function saveReport(fields) {
  const name = await confirmAction({ title: 'Save report', text: 'Saved reports appear on the Reports overview so you can open them again.', confirmLabel: 'Save', reason: 'Report name' })
  if (name === false) return
  if (!name.trim()) return toast('Enter a name to save the report', 'error')
  insertRecord('savedReports', { id: nextId('savedReports', 'RP', 3), name: name.trim(), createdAt: new Date().toISOString(), ...fields })
  toast(`Saved “${name.trim()}”`)
}
