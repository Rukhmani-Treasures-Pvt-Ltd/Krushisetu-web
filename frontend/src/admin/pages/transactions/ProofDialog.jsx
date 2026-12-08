import { CheckCircle2, Flag } from 'lucide-react'
import { dateTime, inr } from '../../lib/format.js'
import { approvePayments, rejectPayments } from '../../lib/txnActions.js'
import { Button, InfoList } from '../../ui/basics.jsx'
import { Modal } from '../../ui/Overlay.jsx'

// The payment proof a user uploaded, next to what they should have paid.
// Sample data has no real image, so the screenshot is drawn from the payment record.
export function ProofDialog({ txn, user, plan, onClose, onFlag }) {
  const pending = txn.status === 'pending' && txn.proof
  return (
    <Modal
      open
      onClose={onClose}
      size="max-w-2xl"
      title={`Payment proof · ${txn.id}`}
      footer={
        pending ? (
          <>
            {onFlag && (
              <Button
                variant="ghost"
                icon={Flag}
                onClick={() => {
                  onFlag()
                  onClose()
                }}
              >
                Needs Review
              </Button>
            )}
            <Button
              variant="danger-outline"
              onClick={async () => {
                onClose()
                await rejectPayments([txn])
              }}
            >
              Reject
            </Button>
            <Button
              onClick={async () => {
                onClose()
                await approvePayments([txn])
              }}
            >
              Approve Payment
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <figure className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
          <div className="mx-auto max-w-56 rounded-xl bg-white p-4 text-center shadow-sm">
            <CheckCircle2 className="mx-auto size-10 text-green-600" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-gray-900">{txn.method === 'Bank Transfer' ? 'Transfer Successful' : 'Payment Successful'}</p>
            <p className="mt-1 text-2xl font-bold text-gray-900">{inr(txn.amount)}</p>
            <p className="mt-2 text-xs text-gray-500">To: KrushiSetu Agri Solutions</p>
            <p className="text-xs text-gray-500">{dateTime(txn.createdAt)}</p>
            <p className="mt-2 font-mono text-[11px] break-all text-gray-600">Ref: {txn.gatewayRef}</p>
          </div>
          <figcaption className="mt-3 text-center text-xs text-gray-500">{txn.proof}</figcaption>
        </figure>
        <div>
          <p className="mb-3 text-sm font-semibold text-gray-900">Check against</p>
          <InfoList
            items={[
              ['User', user ? `${user.name} (${user.id})` : 'Deleted user'],
              ['Mobile', user ? `+91 ${user.phone}` : '—'],
              ['Plan', plan?.name ?? txn.planId],
              ['Plan Price', inr(plan?.price ?? txn.amount)],
              ['Amount Paid', inr(txn.amount)],
              ['Method', txn.method],
              ['Reference', txn.gatewayRef],
            ]}
          />
          {plan && plan.price !== txn.amount && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Amount paid does not match the plan price.</p>}
        </div>
      </div>
    </Modal>
  )
}
