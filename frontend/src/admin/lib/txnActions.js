// Payment verification, retries and refunds.
import { assignPlan, cancelSubscription } from './billing.js'
import { confirmAction } from './confirm.js'
import { getDb, updateMany, updateRecord } from './db.js'
import { DAY } from './format.js'
import { toast } from './toast.js'

const now = () => new Date().toISOString()

// Approving a manual payment marks it successful and starts the plan it paid for.
export async function approvePayments(txns) {
  const ok = await confirmAction({
    title: txns.length === 1 ? `Approve payment ${txns[0].id}?` : `Approve ${txns.length} payments?`,
    text: 'The payment is marked successful and the plan starts today.',
    confirmLabel: 'Approve',
  })
  if (ok === false) return
  const db = getDb()
  for (const txn of txns) {
    const user = db.users.find((u) => u.id === txn.userId)
    const sub = user && assignPlan(user, txn.planId, { amount: txn.amount, method: txn.method, record: false, quiet: true })
    updateRecord('transactions', txn.id, { status: 'successful', review: 'approved', reviewedAt: now(), subscriptionId: sub?.id ?? '' })
  }
  toast(txns.length === 1 ? `${txns[0].id} approved` : `${txns.length} payments approved`)
}

export async function rejectPayments(txns) {
  const reason = await confirmAction({
    title: txns.length === 1 ? `Reject payment ${txns[0].id}?` : `Reject ${txns.length} payments?`,
    text: 'The user is told the payment proof could not be verified.',
    danger: true,
    confirmLabel: 'Reject',
    reason: 'Reason (sent to the user)',
  })
  if (reason === false) return
  updateMany('transactions', txns.map((t) => t.id), { status: 'failed', review: 'rejected', reviewedAt: now(), failureReason: reason || 'Proof not valid' })
  toast(txns.length === 1 ? `${txns[0].id} rejected` : `${txns.length} payments rejected`)
}

export function markNeedsReview(txn) {
  updateRecord('transactions', txn.id, { review: 'needs_review' })
  toast(`${txn.id} flagged for review`)
}

// Sends the user a fresh payment link; the payment goes back to pending.
export function retryPayments(ids) {
  updateMany('transactions', ids, (t) => ({ status: 'pending', retriedAt: now(), retries: (t.retries ?? 0) + 1, review: '' }))
  toast(ids.length === 1 ? `Payment link sent for ${ids[0]}` : `Payment links sent for ${ids.length} payments`)
}

export async function initiateRefund(txn) {
  const reason = await confirmAction({ title: `Refund ${txn.id}?`, text: 'This creates a refund request for the full amount.', confirmLabel: 'Create Refund', reason: 'Reason for refund' })
  if (reason === false) return
  updateRecord('transactions', txn.id, { refund: { reason: reason || 'Other', requestedAt: now(), status: 'requested', by: 'admin' } })
  toast(`Refund requested for ${txn.id}`)
}

// Processing a refund also cancels the plan it paid for, if it is still running.
export async function processRefunds(txns) {
  const ok = await confirmAction({
    title: txns.length === 1 ? `Process refund for ${txns[0].id}?` : `Process ${txns.length} refunds?`,
    text: 'Money goes back to the original payment method within 5–7 working days. Any active plan paid by it is cancelled.',
    confirmLabel: 'Process Refund',
  })
  if (ok === false) return
  const db = getDb()
  for (const txn of txns) {
    updateRecord('transactions', txn.id, (t) => ({ status: 'refunded', refund: { ...t.refund, status: 'processed', processedAt: now(), refId: `rfnd_${t.id.slice(3)}` } }))
    const sub = db.subscriptions.find((s) => s.id === txn.subscriptionId)
    if (sub?.status === 'active') cancelSubscription(sub)
  }
  toast(txns.length === 1 ? `Refund processed for ${txns[0].id}` : `${txns.length} refunds processed`)
}

export async function rejectRefunds(txns) {
  const reason = await confirmAction({ title: txns.length === 1 ? `Reject refund for ${txns[0].id}?` : `Reject ${txns.length} refunds?`, danger: true, confirmLabel: 'Reject Refund', reason: 'Reason (sent to the user)' })
  if (reason === false) return
  updateMany('transactions', txns.map((t) => t.id), (t) => ({ refund: { ...t.refund, status: 'rejected', processedAt: now(), note: reason } }))
  toast(txns.length === 1 ? `Refund rejected for ${txns[0].id}` : `${txns.length} refunds rejected`)
}

// A plain-text receipt the admin can download or forward.
export function downloadReceipt(txn, user, plan) {
  const lines = [
    'KRUSHISETU AGRI SOLUTIONS PVT. LTD.',
    'Payment Receipt',
    '',
    `Receipt No.     : ${txn.id}`,
    `Date            : ${new Date(txn.createdAt).toLocaleString('en-IN')}`,
    `Received from   : ${user?.name ?? 'Deleted user'} (${txn.userId})`,
    `For             : ${plan?.name ?? txn.planId}`,
    `Payment method  : ${txn.method}`,
    `Reference       : ${txn.gatewayRef}`,
    `Amount          : Rs. ${txn.amount.toLocaleString('en-IN')} (incl. GST)`,
    `Status          : ${txn.status.toUpperCase()}`,
    '',
    'This is a computer generated receipt.',
  ]
  const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/plain' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `receipt-${txn.id}.txt`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Gateway payouts, one per week: gross collections minus 2% gateway fee and 18% GST on that fee.
export function settlements(db, weeks = 12, at = Date.now()) {
  const day = new Date(at)
  day.setHours(0, 0, 0, 0)
  const monday = day.getTime() - ((day.getDay() + 6) % 7) * DAY
  const paid = db.transactions.filter((t) => (t.status === 'successful' || t.status === 'refunded') && !String(t.method).startsWith('Manual'))
  return Array.from({ length: weeks }, (_, i) => {
    const from = monday - i * 7 * DAY
    const to = from + 7 * DAY
    const txns = paid.filter((t) => {
      const time = new Date(t.createdAt).getTime()
      return time >= from && time < to
    })
    const gross = txns.reduce((a, t) => a + t.amount, 0)
    const refunds = txns.filter((t) => t.status === 'refunded').reduce((a, t) => a + t.amount, 0)
    const fee = Math.round(gross * 0.02)
    const gst = Math.round(fee * 0.18)
    const payoutOn = to + 2 * DAY
    const settled = payoutOn <= at
    return {
      id: `STL${new Date(from).toISOString().slice(2, 10).replace(/-/g, '')}`,
      from,
      to: to - 1,
      payoutOn,
      count: txns.length,
      txns,
      gross,
      refunds,
      fee,
      gst,
      net: gross - refunds - fee - gst,
      status: settled ? 'settled' : i === 0 ? 'scheduled' : 'pending',
      utr: settled ? `HDFCN${String(from).slice(-9)}` : '',
    }
  }).filter((s) => s.count)
}
