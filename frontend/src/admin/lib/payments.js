// Payments for contact packs and boosts (backend payments/, docs/Payments-Module.md).
import { boostPlanLabel, packLabel } from './analytics.js'
import { confirmAction } from './confirm.js'
import { inr } from './format.js'
import { problem, refresh, send } from './server.js'
import { toast } from './toast.js'

export const paymentPath = (payment) => `/admin/payments/${payment.id}`

// Server status -> [StatusBadge colour key, label]. "abandoned": a checkout left open over 30 minutes.
export const paymentStatuses = {
  paid: ['successful', 'Paid'],
  created: ['pending', 'Waiting'],
  abandoned: ['expired', 'Abandoned'],
  failed: ['failed', 'Failed'],
  cancelled: ['closed', 'Cancelled'],
  refunded: ['refunded', 'Refunded'],
}
// The website records a window closed without trying as failed with this reason; staff see "Cancelled".
export const shownStatus = (payment) => (payment.status === 'failed' && payment.failureReason === 'Checkout closed' ? 'cancelled' : payment.status)
export const paymentStatusOptions = Object.entries(paymentStatuses).map(([id, [, label]]) => [id, label])
export const statusLabel = (payment) => paymentStatuses[shownStatus(payment)]?.[1] ?? payment.status
export const kindOptions = [['pack', 'Contact pack'], ['boost', 'Boost']]
export const gatewayLabel = (id) => ({ razorpay: 'Razorpay', simulator: 'Test checkout' })[id] ?? id

// "Standard pack" or "Day Boost".
export const itemLabel = (payment) => (payment.kind === 'pack' ? `${packLabel(payment.item)} pack` : boostPlanLabel(payment.item))

// What the payment gave ("20 credits", "30 hours") and, after a refund, what was taken back.
export function givenText(payment) {
  const result = payment.result ?? {}
  if (result.credits != null) return `${result.credits} credit${result.credits === 1 ? '' : 's'}`
  if (result.hours != null) return `${result.hours} boost hours`
  return '—'
}

export function takenBackText(payment) {
  const result = payment.refundResult ?? {}
  if (result.credits != null) return `${result.credits} credit${result.credits === 1 ? '' : 's'}`
  if (result.hours != null) return `${Math.round(result.hours * 10) / 10} boost hours`
  return 'Nothing'
}

// A checkout still waiting (or failed) can be asked about again; the gateway may have taken the money.
export const canCheck = (payment) => ['created', 'abandoned', 'failed'].includes(payment.status)

export async function checkPayment(payment) {
  try {
    const result = await send(`${paymentPath(payment)}/check/`)
    toast(result.status === 'paid' ? `Payment #${payment.id} was paid; ${itemLabel(result)} given` : `The gateway has no payment for #${payment.id} yet`)
    refresh('/admin/payments', '/admin/credits', '/admin/stats', '/admin/analytics')
    return result
  } catch (error) {
    toast(problem(error), 'error')
    return null
  }
}

// Super Admins only. Refunds the whole amount and takes back what is left of what it bought.
export async function refundPayment(payment) {
  const what =
    payment.kind === 'pack'
      ? 'The credits from this pack that the buyer has not used yet are taken back.'
      : 'The boost ends now, and hours not yet used are taken back.'
  const note = await confirmAction({
    title: `Refund ${inr(payment.amount)} to ${payment.user?.name ?? 'this user'}?`,
    text: `${what} ${payment.test ? 'This is a test payment, so no real money moves.' : 'The money goes back to how they paid, through Razorpay.'} They get a notification.`,
    danger: true,
    confirmLabel: 'Refund',
    reason: 'Why? (kept in the activity log)',
  })
  if (note === false) return null
  try {
    const result = await send(`${paymentPath(payment)}/refund/`, { note })
    toast(`Refunded ${inr(result.amount)}; took back ${takenBackText(result).toLowerCase()}`)
    refresh('/admin/')
    return result
  } catch (error) {
    toast(problem(error), 'error')
    return null
  }
}
