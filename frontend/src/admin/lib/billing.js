// Plans and payments changed by an admin (manual renewals, plan changes, refunds).
import { getDb, setCollection, updateRecord } from './db.js'
import { toast } from './toast.js'

const iso = (t) => new Date(t).toISOString()

function nextTxnId(db) {
  const max = db.transactions.reduce((top, t) => Math.max(top, Number(t.id.slice(3)) || 0), 8297000)
  return `TXN${max + 7}`
}
function nextSubId(db) {
  const max = db.subscriptions.reduce((top, s) => Math.max(top, Number(s.id.slice(3)) || 0), 2400)
  return `SUB${String(max + 1).padStart(7, '0')}`
}

// Starts a plan for a user from today (or after the current one, for renewals).
// `paid` records a successful manual payment of `amount`.
export function assignPlan(user, planId, { months, amount, method = 'Manual (Admin)', renewFrom, remarks = '', record = true, quiet = false } = {}) {
  const db = getDb()
  const plan = db.plans.find((p) => p.id === planId)
  const start = renewFrom ? new Date(renewFrom.end) : new Date()
  const end = new Date(start)
  end.setMonth(end.getMonth() + (months ?? plan.months))
  const sub = {
    id: nextSubId(db),
    userId: user.id,
    planId,
    start: iso(start),
    end: iso(end),
    amount: amount ?? plan.price,
    status: 'active',
    autoRenew: false,
    renewedFrom: renewFrom?.id ?? '',
    remarks,
  }
  const txn = record && sub.amount > 0 && {
    id: nextTxnId(db),
    userId: user.id,
    subscriptionId: sub.id,
    planId,
    amount: sub.amount,
    method,
    status: 'successful',
    createdAt: iso(Date.now()),
    gatewayRef: `manual_${Date.now().toString(36)}`,
    kind: 'subscription',
  }
  // A plan change replaces the current plan; a renewal extends it.
  if (!renewFrom) {
    setCollection('subscriptions', (list) => list.map((s) => (s.userId === user.id && s.status === 'active' ? { ...s, status: 'cancelled' } : s)))
  }
  setCollection('subscriptions', (list) => [...list, sub])
  if (txn) setCollection('transactions', (list) => [...list, txn])
  updateRecord('users', user.id, { planId })
  if (!quiet) toast(renewFrom ? `Renewed until ${end.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : `${plan.name} assigned to ${user.name}`)
  return sub
}

export function cancelSubscription(sub) {
  updateRecord('subscriptions', sub.id, { status: 'cancelled', autoRenew: false })
  const db = getDb()
  const stillActive = db.subscriptions.some((s) => s.userId === sub.userId && s.status === 'active')
  if (!stillActive) updateRecord('users', sub.userId, { planId: 'free' })
  toast(`${sub.id} cancelled`)
}
