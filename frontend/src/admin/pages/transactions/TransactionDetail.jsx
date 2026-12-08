import { useState } from 'react'
import { Check, Download, FileImage, RefreshCw, Undo2, X } from 'lucide-react'
import { Link, Navigate, useParams } from 'react-router'
import { useDb } from '../../lib/db.js'
import { personLink } from '../../lib/derive.js'
import { dateTime, inr } from '../../lib/format.js'
import {
  approvePayments, downloadReceipt, initiateRefund, processRefunds, rejectPayments, rejectRefunds, retryPayments,
} from '../../lib/txnActions.js'
import { Avatar, Button, Card, InfoList, LinkButton, PageHeader } from '../../ui/basics.jsx'
import { StatusBadge } from '../../ui/Badge.jsx'
import { IdLink } from '../../ui/cells.jsx'
import { Timeline } from '../../ui/Timeline.jsx'
import { ProofDialog } from './ProofDialog.jsx'

// One payment (TR02): amounts, gateway details, the user, and what happened to it.
export default function TransactionDetail() {
  const { id } = useParams()
  const db = useDb()
  const [proof, setProof] = useState(false)
  const t = db.transactions.find((x) => x.id === id)
  if (!t) return <Navigate to="/admin/transactions" replace />

  const user = db.users.find((u) => u.id === t.userId)
  const plan = db.plans.find((p) => p.id === t.planId)
  const manual = t.status === 'pending' && Boolean(t.proof)
  const base = Math.round(t.amount / 1.18)

  const events = [
    { at: t.createdAt, kind: 'payment', title: 'Payment initiated', text: `${inr(t.amount)} via ${t.method}` },
    t.proof && { at: t.createdAt, kind: 'document', title: 'Proof uploaded', text: t.proof },
    t.status === 'failed' && { at: t.reviewedAt ?? t.createdAt, kind: 'payment', title: 'Payment failed', text: t.failureReason },
    t.retriedAt && { at: t.retriedAt, kind: 'message', title: 'Payment link sent', text: `Attempt ${t.retries ?? 1}` },
    t.review === 'approved' && { at: t.reviewedAt, kind: 'payment', title: 'Verified by admin', text: 'Plan activated' },
    (t.status === 'successful' || t.status === 'refunded') && !t.review && { at: t.createdAt, kind: 'payment', title: 'Payment successful', text: t.gatewayRef },
    t.refund && { at: t.refund.requestedAt, kind: 'note', title: 'Refund requested', text: t.refund.reason },
    t.refund && t.refund.status !== 'requested' && { at: t.refund.processedAt ?? new Date(new Date(t.refund.requestedAt).getTime() + 2 * 86400000).toISOString(), kind: 'payment', title: t.refund.status === 'processed' ? 'Refund processed' : 'Refund rejected', text: t.refund.refId ?? t.refund.note ?? '' },
  ]
    .filter(Boolean)
    .sort((a, b) => b.at.localeCompare(a.at))

  return (
    <div>
      <PageHeader
        title="Transaction Details"
        crumbs={[['Dashboard', '/admin'], ['Transactions', '/admin/transactions'], [t.id]]}
        actions={
          <>
            {t.status !== 'failed' && (
              <Button variant="secondary" icon={Download} onClick={() => downloadReceipt(t, user, plan)}>
                Receipt
              </Button>
            )}
            {manual && (
              <>
                <Button variant="outline" icon={FileImage} onClick={() => setProof(true)}>
                  View Proof
                </Button>
                <Button variant="danger-outline" icon={X} onClick={() => rejectPayments([t])}>
                  Reject
                </Button>
                <Button icon={Check} onClick={() => approvePayments([t])}>
                  Approve
                </Button>
              </>
            )}
            {t.status === 'failed' && (
              <Button icon={RefreshCw} onClick={() => retryPayments([t.id])}>
                Send Payment Link
              </Button>
            )}
            {t.status === 'successful' && !t.refund && (
              <Button variant="danger-outline" icon={Undo2} onClick={() => initiateRefund(t)}>
                Initiate Refund
              </Button>
            )}
            {t.refund?.status === 'requested' && (
              <>
                <Button variant="danger-outline" icon={X} onClick={() => rejectRefunds([t])}>
                  Reject Refund
                </Button>
                <Button icon={Check} onClick={() => processRefunds([t])}>
                  Process Refund
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm text-gray-500">Amount</p>
                <p className="text-3xl font-bold text-gray-900">{inr(t.amount)}</p>
                <p className="mt-1 text-sm text-gray-500">{dateTime(t.createdAt)}</p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <StatusBadge status={t.status} />
                {t.refund && <StatusBadge status={t.refund.status === 'requested' ? 'pending' : t.refund.status} label={`Refund ${t.refund.status}`} />}
              </div>
            </div>
            <div className="mt-5 grid gap-6 sm:grid-cols-2">
              <InfoList
                items={[
                  ['Transaction ID', t.id],
                  ['Gateway Reference', <span key="g" className="font-mono text-xs">{t.gatewayRef}</span>],
                  ['Payment Method', t.method],
                  ['Payment For', plan?.name ?? t.planId],
                  ['Subscription', t.subscriptionId ? <IdLink key="s" to={`/admin/subscriptions/${t.subscriptionId}`}>{t.subscriptionId}</IdLink> : '—'],
                ]}
              />
              <InfoList
                items={[
                  ['Plan Amount', inr(base)],
                  ['GST (18%)', inr(t.amount - base)],
                  ['Total Paid', <strong key="t">{inr(t.amount)}</strong>],
                  t.failureReason && ['Failure Reason', <span key="f" className="text-red-600">{t.failureReason}</span>],
                  t.refund && ['Refund Reason', t.refund.reason],
                ].filter(Boolean)}
              />
            </div>
          </Card>
          <Card title="Payment Timeline">
            <Timeline events={events} />
          </Card>
        </div>

        <Card title="Paid By" action={user && <LinkButton size="sm" variant="outline" to={personLink(user)}>Open Profile</LinkButton>}>
          {user ? (
            <>
              <div className="mb-4 flex items-center gap-3">
                <Avatar name={user.name} photo={user.photo} size="size-12 text-sm" />
                <div>
                  <Link to={personLink(user)} className="font-semibold text-gray-900 hover:text-green-700 hover:underline">
                    {user.name}
                  </Link>
                  <p className="text-sm text-gray-500">{user.company ?? `${user.district}, Maharashtra`}</p>
                </div>
              </div>
              <InfoList
                items={[
                  ['User ID', user.id],
                  ['User Type', user.role === 'buyer' ? 'Buyer' : 'Farmer'],
                  ['Mobile', `+91 ${user.phone}`],
                  ['Email', user.email || '—'],
                  ['Payments Made', String(db.transactions.filter((x) => x.userId === user.id && x.status === 'successful').length)],
                ]}
              />
            </>
          ) : (
            <p className="text-sm text-gray-500">This user account was deleted.</p>
          )}
        </Card>
      </div>

      {proof && <ProofDialog txn={t} user={user} plan={plan} onClose={() => setProof(false)} />}
    </div>
  )
}
