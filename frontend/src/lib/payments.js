import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { updateAccount } from './account.js'
import { api, ApiError } from './api.js'

// Paying for contact packs and boosts (backend payments/, docs/Payments-Module.md).
// pay() asks the server for an order (the server sets the price), opens the checkout, then sends the
// checkout's signed reply back to be checked; only then are the credits or the boost given.
// With Razorpay keys on the server, Razorpay's own window opens. Until then the server runs a
// simulator and <TestCheckoutHost> stands in for Razorpay's window: the same steps, no money.

// ---------- a tiny store: the payment settings and the open test checkout ----------

let state = { config: { status: 'idle', data: null }, testCheckout: null }
const listeners = new Set()

function update(next) {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const getState = () => state

// ---------- settings: gateway, test mode, pack and boost prices ----------

async function loadConfig() {
  if (state.config.status === 'loading') return
  update({ config: { ...state.config, status: 'loading' } })
  try {
    update({ config: { status: 'ready', data: await api('/payments/config/', { auth: false }) } })
  } catch {
    update({ config: { ...state.config, status: 'error' } })
  }
}

// { status, available, testMode, boostPlans: [{ id, hours, price }], packs, reload }
export function usePaymentConfig() {
  const { config } = useSyncExternalStore(subscribe, getState)
  useEffect(() => {
    if (config.status === 'idle') loadConfig()
  }, [config.status])
  const data = config.data ?? {}
  return {
    status: config.status,
    available: Boolean(data.available),
    testMode: Boolean(data.testMode),
    boostPlans: data.boostPlans ?? [],
    packs: data.packs ?? [],
    reload: loadConfig,
  }
}

// ---------- the checkout windows ----------

const RAZORPAY_JS = 'https://checkout.razorpay.com/v1/checkout.js'
let razorpayScript = null

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve()
  razorpayScript ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = RAZORPAY_JS
    script.onload = resolve
    script.onerror = () => {
      razorpayScript = null
      script.remove()
      reject(new ApiError(0, { code: 'checkout_blocked' }))
    }
    document.head.appendChild(script)
  })
  return razorpayScript
}

// Razorpay's window. Resolves with its signed reply, { error } when the last try failed and the
// window was closed, or null when it was closed without trying. A failed try keeps the window open
// so the user can pay another way.
async function razorpay(checkout) {
  await loadRazorpay()
  return new Promise((resolve) => {
    let lastError = null
    const window_ = new window.Razorpay({
      key: checkout.keyId,
      order_id: checkout.orderId,
      amount: checkout.amount,
      currency: checkout.currency,
      name: checkout.name,
      description: checkout.description,
      prefill: checkout.prefill,
      theme: { color: '#16a249' },
      handler: resolve,
      modal: { ondismiss: () => resolve(lastError ? { error: lastError } : null) },
    })
    window_.on('payment.failed', (response) => {
      lastError = response.error
    })
    window_.open()
  })
}

// The simulator's window (<TestCheckoutHost>), with the same three outcomes as razorpay().
function simulator(checkout) {
  return new Promise((resolve) => {
    update({
      testCheckout: {
        checkout,
        finish: (reply) => {
          update({ testCheckout: null })
          resolve(reply)
        },
      },
    })
  })
}

export const useTestCheckout = () => useSyncExternalStore(subscribe, getState).testCheckout

// The test window's Pay / Decline buttons. Returns the signed reply, or { error }.
export const testPay = (orderId, outcome) => api('/payments/simulator/pay/', { method: 'POST', body: { orderId, outcome } })

// ---------- paying ----------

// The reason kept when the window is closed without trying; the Payments page shows it as Cancelled.
export const CLOSED = 'Checkout closed'

function finish({ payment, credits }) {
  if (payment.kind === 'pack') updateAccount({ contactCredits: credits })
  return { status: payment.status, payment, credits }
}

// pay({ kind: 'pack', item: 'standard' }) or pay({ kind: 'boost', item: 'day', listingId }).
// label: what is being bought, in the reader's language, for the checkout window.
// Resolves with { status } where status is:
//   'paid'      payment.result has what was given ({ credits } or { hours, until })
//   'refunded'  paid, but the boost could no longer be given, so the money went straight back
//   'cancelled' the window was closed; 'failed' the payment was declined (reason)
//   'pending'   paid, but the reply could not be checked yet; the server confirms it with the gateway
// Throws ApiError when the order cannot be made (e.g. 'payments_unavailable', 'boost_same_crop').
export async function pay(purchase, { label } = {}) {
  const order = await api('/payments/orders/', { method: 'POST', body: purchase })
  const checkout = { ...order.checkout, description: label || order.checkout.description }
  const reply = checkout.gateway === 'simulator' ? await simulator(checkout) : await razorpay(checkout)
  const { orderId } = checkout

  if (!reply || reply.error) {
    const reason = reply?.error?.description ?? ''
    const result = await api(`/payments/orders/${orderId}/cancel/`, { method: 'POST', body: { reason: reason || CLOSED } }).catch(() => null)
    // A retry inside the window may have gone through after all.
    if (result && ['paid', 'refunded'].includes(result.payment.status)) return finish(result)
    return { status: reply ? 'failed' : 'cancelled', reason, orderId }
  }

  try {
    return finish(
      await api('/payments/verify/', {
        method: 'POST',
        body: { orderId, paymentId: reply.razorpay_payment_id, signature: reply.razorpay_signature },
      }),
    )
  } catch {
    return { status: 'pending', orderId }
  }
}

// The text for a pay() result or error, in the reader's language. Null when there is nothing to say.
export function paymentMessage(t, outcome) {
  const text = t.pay
  if (outcome instanceof Error) {
    if (outcome.status === 429) return text.errors.throttled
    return text.errors[outcome.code] ?? t.boost.errors[outcome.code] ?? (outcome.body?.detail || text.generic)
  }
  if (outcome.status === 'cancelled') return text.cancelled
  // The gateway's reason ends with its own full stop; the sentence adds one.
  if (outcome.status === 'failed') return text.failed(outcome.reason.trim().replace(/[.।]$/, ''))
  if (outcome.status === 'pending') return text.pending
  if (outcome.status === 'refunded') return text.boostRefunded
  return null
}

// ---------- history ----------

// The signed-in user's last 50 payments: { items, status, reload }.
export function useMyPayments() {
  const [result, setResult] = useState({ status: 'loading', items: [] })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    api('/payments/mine/')
      .then((items) => current && setResult({ status: 'ready', items }))
      .catch(() => current && setResult((old) => ({ ...old, status: 'error' })))
    return () => {
      current = false
    }
  }, [attempt])
  const reload = useCallback(() => {
    setResult((old) => ({ ...old, status: 'loading' }))
    setAttempt((n) => n + 1)
  }, [])
  return { ...result, reload }
}
