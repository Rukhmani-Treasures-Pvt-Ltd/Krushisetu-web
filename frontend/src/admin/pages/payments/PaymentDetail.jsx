import { CreditCard, Gift, IndianRupee, ReceiptText, RefreshCw, Undo2 } from 'lucide-react'
import { Link, Navigate, useParams } from 'react-router'
import { dateTime, inr } from '../../lib/format.js'
import { creditReasonLabels, sentence } from '../../lib/live.js'
import { canCheck, checkPayment, gatewayLabel, givenText, itemLabel, refundPayment, shownStatus, takenBackText } from '../../lib/payments.js'
import { useServer } from '../../lib/server.js'
import { useAdmin } from '../../lib/session.js'
import { Button, Card, Empty, InfoList, PageHeader } from '../../ui/basics.jsx'
import { Pill } from '../../ui/Badge.jsx'
import { DataTable } from '../../ui/DataTable.jsx'
import { LoadError, Loading, Notice, UserCell } from '../../ui/Live.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'
import { PaymentStatus } from './PaymentsList.jsx'

const crumbs = (last) => [['Dashboard', '/admin'], ['Payments', '/admin/payments'], [last]]
const confirmedBy = { checkout: 'Checkout reply (signature checked)', webhook: 'Razorpay webhook', check: 'Checked with the gateway' }
const mono = (text) => (text ? <span className="font-mono text-xs">{text}</span> : '')

export default function PaymentDetail() {
  const { id } = useParams()
  const admin = useAdmin()
  const valid = /^\d+$/.test(id)
  const { data: p, status, error, reload } = useServer(valid ? `/admin/payments/${id}/` : null)
  if (!valid) return <Navigate to="/admin/payments" replace />
  if (!p) {
    return (
      <div>
        <PageHeader title="Payment" crumbs={crumbs(`#${id}`)} />
        <Card>{status === 'error' ? <LoadError error={error} onRetry={reload} /> : <Loading />}</Card>
      </div>
    )
  }

  const actions = [
    canCheck(p) && (
      <Button key="check" icon={RefreshCw} variant="outline" onClick={() => checkPayment(p)}>
        Check with Gateway
      </Button>
    ),
    admin?.isSuperuser && p.status === 'paid' && (
      <Button key="refund" icon={Undo2} variant="danger-outline" onClick={() => refundPayment(p)}>
        Refund
      </Button>
    ),
  ].filter(Boolean)

  return (
    <div>
      <PageHeader title={`Payment #${p.id}`} subtitle={`${itemLabel(p)} · ${inr(p.amount)}`} crumbs={crumbs(`#${p.id}`)} actions={actions} />

      {p.test && <Notice>Test payment on the built-in checkout: no money was taken{p.status === 'refunded' ? ' or given back' : ''}.</Notice>}
      {p.status === 'refunded' && (
        <Notice tone="blue">
          <strong>Refunded{p.refundedAt ? ` on ${dateTime(p.refundedAt)}` : ''}</strong> by {p.refundedBy || 'staff'}: {sentence(p.refundNote)} Took back {takenBackText(p).toLowerCase()}.
        </Notice>
      )}
      {p.status === 'failed' && (
        <Notice tone="red">
          <strong>{shownStatus(p) === 'cancelled' ? 'Cancelled:' : 'Failed:'}</strong> {shownStatus(p) === 'cancelled' ? 'the user closed the payment window.' : sentence(p.failureReason) || 'No reason given.'} Nothing was given. If the user paid later in the same checkout, Check with Gateway confirms it.
        </Notice>
      )}
      {(p.status === 'created' || p.status === 'abandoned') && (
        <Notice>
          {p.status === 'abandoned' ? 'The checkout was left open for over 30 minutes.' : 'The checkout is still open.'} If money was taken, the webhook or Check with Gateway confirms it and gives
          what was bought.
        </Notice>
      )}
      {p.status === 'paid' && !admin?.isSuperuser && <Notice tone="blue">Only a Super Admin can refund a payment.</Notice>}

      <StatGrid>
        <StatCard label="Amount" value={inr(p.amount)} icon={IndianRupee} tone="orange" hint={p.test ? 'test payment' : 'paid by the user'} />
        <StatCard label="Status" value={<PaymentStatus status={shownStatus(p)} />} icon={ReceiptText} />
        <StatCard label="Given" value={givenText(p)} icon={Gift} tone="teal" hint={p.status === 'refunded' ? `took back ${takenBackText(p).toLowerCase()}` : p.kind === 'boost' && p.result?.until ? `boosted until ${dateTime(p.result.until)}` : undefined} />
        <StatCard label="Gateway" value={gatewayLabel(p.gateway)} icon={CreditCard} tone="blue" hint={p.confirmedBy ? confirmedBy[p.confirmedBy] : undefined} />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="grid content-start gap-4">
          <Card title="Details">
            <InfoList
              items={[
                ['Item', itemLabel(p)],
                p.kind === 'boost' && [
                  'Listing',
                  p.listingId ? (
                    <Link to={`/admin/listings/${p.listingId}`} className="font-semibold text-green-700 hover:underline">
                      #{p.listingId} {p.listingTitle}
                    </Link>
                  ) : (
                    `${p.listingTitle || '—'} (deleted)`
                  ),
                ],
                ['Amount', inr(p.amount)],
                ['Started', dateTime(p.createdAt)],
                ['Paid', p.paidAt ? dateTime(p.paidAt) : ''],
                ['Confirmed by', confirmedBy[p.confirmedBy] ?? ''],
                ['Order ID', mono(p.orderId)],
                ['Payment ID', mono(p.paymentId)],
                p.failureReason && ['Failure reason', p.failureReason],
                p.refundId && ['Refund ID', mono(p.refundId)],
                p.refundedAt && ['Refunded', dateTime(p.refundedAt)],
                p.refundedBy && ['Refunded by', p.refundedBy],
              ]}
            />
          </Card>
        </div>
        <div className="grid content-start gap-4">
          <Card title="Paid By">
            <UserCell user={p.user} sub={`${p.user?.phone ?? ''}${p.user?.role ? ` · ${p.user.role === 'buyer' ? 'Buyer' : 'Farmer'}` : ''}`} />
            {!p.user?.id && <p className="mt-2 text-xs text-gray-500">The account was deleted; the name and number are kept with the payment.</p>}
          </Card>
          {p.kind === 'pack' && (
            <Card title="Credit Changes" subtitle="Credits this payment added or took back" bodyClass="">
              {p.creditEntries.length ? (
                <DataTable
                  noun="changes"
                  caption="Credit changes from this payment"
                  rows={p.creditEntries}
                  columns={[
                    { key: 'createdAt', label: 'Date', render: (e) => dateTime(e.createdAt) },
                    { key: 'reason', label: 'Type', render: (e) => <Pill tone={e.change > 0 ? 'green' : 'violet'}>{creditReasonLabels[e.reason] ?? e.reason}</Pill> },
                    {
                      key: 'change', label: 'Change', align: 'right',
                      render: (e) => <span className={`font-semibold ${e.change > 0 ? 'text-green-700' : 'text-red-600'}`}>{e.change > 0 ? `+${e.change}` : e.change}</span>,
                    },
                    { key: 'balance', label: 'Balance', align: 'right', render: (e) => e.balance },
                  ]}
                />
              ) : (
                <div className="p-5">
                  <Empty title="No credits given" text="Credits are added once the payment is confirmed." />
                </div>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
