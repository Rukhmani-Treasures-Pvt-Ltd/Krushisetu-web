import { useState } from 'react'
import { CreditCard, FlaskConical, LoaderCircle, X } from 'lucide-react'
import { useT } from '../lib/i18n.js'
import { useModal } from '../lib/modal.js'
import { testPay, useTestCheckout } from '../lib/payments.js'

// Stands in for Razorpay's payment window while the server's simulator is on (no keys yet).
// Like Razorpay's: Pay signs the order, Decline fails this try but keeps the window open, and closing
// it gives up (with the last decline, if any).
function TestCheckout({ checkout, finish }) {
  const t = useT()
  const text = t.pay.checkout
  const [busy, setBusy] = useState(false)
  const [declined, setDeclined] = useState(null)
  const [failed, setFailed] = useState(false)
  const close = () => !busy && finish(declined ? { error: declined } : null)
  const modal = useModal(close)
  const amount = `₹${(checkout.amount / 100).toLocaleString('en-IN')}`

  async function choose(outcome) {
    setBusy(true)
    setFailed(false)
    try {
      const reply = await testPay(checkout.orderId, outcome)
      if (reply.error) {
        setDeclined(reply.error)
        setBusy(false)
      } else {
        finish(reply)
      }
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <dialog
      {...modal}
      aria-labelledby="test-checkout-title"
      className="m-auto w-[calc(100%-1.5rem)] max-w-sm animate-[fade-up_0.25s_ease-out] rounded-[32px] bg-white p-0 text-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    >
      <div className="relative p-6">
        <button
          type="button"
          onClick={close}
          disabled={busy}
          aria-label={text.close}
          className="absolute top-3 right-3 grid size-10 place-items-center rounded-full text-muted transition hover:bg-[#f3f5f3] hover:text-foreground disabled:opacity-40"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
          <FlaskConical className="size-3.5" aria-hidden="true" />
          {text.badge}
        </span>
        <h2 id="test-checkout-title" className="mt-3 text-xl font-bold tracking-tight">
          {text.title}
        </h2>
        <p className="mt-1 text-sm text-muted">{text.text}</p>

        <div className="mt-5 rounded-2xl bg-[#f3f5f3] p-4">
          <p className="text-sm text-muted">{checkout.description}</p>
          <p className="mt-1 text-3xl font-bold text-foreground">{amount}</p>
          <p className="mt-1 truncate font-mono text-[11px] text-muted">{checkout.orderId}</p>
        </div>

        {(declined || failed) && (
          <p role="alert" className="mt-4 text-sm text-red-600">
            {failed ? text.error : text.declined}
          </p>
        )}

        <div className="mt-5 space-y-2">
          <button
            type="button"
            onClick={() => choose('success')}
            disabled={busy}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary font-semibold text-white shadow-md shadow-primary/20 transition hover:bg-primary/90 disabled:opacity-60"
          >
            {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <CreditCard className="size-4" aria-hidden="true" />}
            {busy ? text.working : text.pay(amount)}
          </button>
          <button
            type="button"
            onClick={() => choose('failure')}
            disabled={busy}
            className="h-11 w-full rounded-full border-2 border-card-line font-medium text-foreground transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-60"
          >
            {text.decline}
          </button>
        </div>
      </div>
    </dialog>
  )
}

// Rendered once in the site layout; shows the test window while pay() waits for it.
export function TestCheckoutHost() {
  const open = useTestCheckout()
  return open ? <TestCheckout key={open.checkout.orderId} checkout={open.checkout} finish={open.finish} /> : null
}
