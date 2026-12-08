import { useState } from 'react'
import {
  AlertTriangle, Check, CheckCircle2, Clock, Download, Eye, FileImage, IndianRupee, MoreHorizontal, RefreshCw, Send, Undo2, X, XCircle,
} from 'lucide-react'
import { getDb, useDb } from '../../lib/db.js'
import { date, dateTime, fmt, inr, inrShort } from '../../lib/format.js'
import { revenueOf } from '../../lib/metrics.js'
import { paymentMethods } from '../../lib/reference.js'
import {
  approvePayments, downloadReceipt, initiateRefund, markNeedsReview, processRefunds, rejectPayments, rejectRefunds, retryPayments,
} from '../../lib/txnActions.js'
import { Button } from '../../ui/basics.jsx'
import { StatusBadge } from '../../ui/Badge.jsx'
import { IdLink, PersonCell } from '../../ui/cells.jsx'
import { ListPage } from '../../ui/ListPage.jsx'
import { Menu } from '../../ui/Overlay.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'
import { ProofDialog } from './ProofDialog.jsx'

// Two small icon buttons for the queue screens: confirm (green) and the other choice.
function Decide({ yes, no, neutral }) {
  const cls = 'grid size-8 place-items-center rounded-lg border'
  return (
    <span className="flex gap-1.5">
      {[yes, no].map(([label, Icon, onClick], i) => (
        <button
          key={label}
          type="button"
          title={label}
          aria-label={label}
          onClick={onClick}
          className={`${cls} ${i === 0 ? 'border-green-600 text-green-700 hover:bg-green-50' : neutral ? 'border-gray-300 text-gray-700 hover:bg-gray-50' : 'border-red-300 text-red-600 hover:bg-red-50'}`}
        >
          <Icon className="size-4" aria-hidden="true" />
        </button>
      ))}
    </span>
  )
}

const pick = (ids) => getDb().transactions.filter((t) => ids.includes(t.id))
const statuses = [['successful', 'Successful'], ['pending', 'Pending'], ['failed', 'Failed'], ['refunded', 'Refunded']]

const titles = {
  all: ['Transactions', 'All payments made on the platform.'],
  verification: ['Payment Verification', 'Check manual UPI and bank transfer proofs, then approve or reject.'],
  failed: ['Failed & Pending Payments', 'Payments that did not go through. Send a new link or mark them paid.'],
  refunds: ['Refunds', 'Refund requests from users and their status.'],
}

// Transactions (TR01) and its queues: verification (TR03), failed & pending (TR04), refunds (TR05).
export default function TransactionsList({ mode = 'all' }) {
  const db = useDb()
  const [proof, setProof] = useState(null)
  const people = new Map(db.users.map((u) => [u.id, u]))
  const plans = new Map(db.plans.map((p) => [p.id, p]))
  const userOf = (t) => people.get(t.userId)
  const planName = (t) => plans.get(t.planId)?.name ?? t.planId
  const all = [...db.transactions].reverse()
  const manual = (t) => t.status === 'pending' && Boolean(t.proof)

  const rows = {
    all,
    verification: all.filter((t) => t.proof),
    failed: all.filter((t) => t.status === 'failed' || (t.status === 'pending' && !t.proof)),
    refunds: all.filter((t) => t.refund),
  }[mode]

  const idCol = { key: 'id', label: 'Transaction ID', render: (t) => <IdLink to={`/admin/transactions/${t.id}`}>{t.id}</IdLink>, sort: (t) => t.id }
  const userCol = { key: 'user', label: 'User', render: (t) => <PersonCell user={userOf(t)} sub={userOf(t)?.role === 'buyer' ? 'Buyer' : 'Farmer'} />, csv: (t) => userOf(t)?.name }
  const planCol = { key: 'plan', label: 'Plan', render: planName, sort: planName, csv: planName }
  const amountCol = { key: 'amount', label: 'Amount', render: (t) => <span className="font-semibold">{inr(t.amount)}</span>, sort: (t) => t.amount, align: 'right', csv: (t) => t.amount }
  const methodCol = { key: 'method', label: 'Method', render: (t) => t.method, sort: (t) => t.method }
  const dateCol = { key: 'date', label: 'Date & Time', render: (t) => dateTime(t.createdAt), sort: (t) => t.createdAt, csv: (t) => dateTime(t.createdAt) }
  const statusCol = { key: 'status', label: 'Status', render: (t) => <StatusBadge status={t.status} />, sort: (t) => t.status }

  const menu = (t) => (
    <Menu
      label={`Actions for ${t.id}`}
      trigger={<MoreHorizontal className="size-4" aria-hidden="true" />}
      items={[
        { label: 'View Details', icon: Eye, to: `/admin/transactions/${t.id}` },
        manual(t) && { label: 'View Proof', icon: FileImage, onClick: () => setProof(t) },
        manual(t) && { label: 'Approve', icon: Check, onClick: () => approvePayments([t]) },
        t.status === 'failed' && { label: 'Send Payment Link', icon: Send, onClick: () => retryPayments([t.id]) },
        t.status === 'successful' && !t.refund && { label: 'Initiate Refund', icon: Undo2, onClick: () => initiateRefund(t) },
        t.refund?.status === 'requested' && { label: 'Process Refund', icon: Check, onClick: () => processRefunds([t]) },
        t.status !== 'failed' && { label: 'Download Receipt', icon: Download, onClick: () => downloadReceipt(t, userOf(t), plans.get(t.planId)) },
      ]}
    />
  )

  const config = {
    all: () => ({
      columns: [idCol, userCol, planCol, amountCol, methodCol, dateCol, statusCol, { key: 'actions', label: 'Actions', render: menu, csv: false }],
      tabs: [{ id: 'all', label: 'All' }, ...statuses.map(([id, label]) => ({ id, label, match: (t) => t.status === id }))],
      stats: (
        <StatGrid className="sm:grid-cols-2 lg:grid-cols-5">
          <StatCard label="Total Revenue" value={inrShort(revenueOf(db.transactions))} icon={IndianRupee} />
          <StatCard label="Successful" value={fmt(db.transactions.filter((t) => t.status === 'successful').length)} icon={CheckCircle2} tone="teal" to="/admin/transactions?tab=successful" />
          <StatCard label="Pending" value={fmt(db.transactions.filter((t) => t.status === 'pending').length)} icon={Clock} tone="amber" to="/admin/transactions?tab=pending" />
          <StatCard label="Failed" value={fmt(db.transactions.filter((t) => t.status === 'failed').length)} icon={XCircle} tone="red" to="/admin/transactions/failed" />
          <StatCard label="Refunded" value={fmt(db.transactions.filter((t) => t.status === 'refunded').length)} icon={Undo2} tone="violet" to="/admin/transactions/refunds" />
        </StatGrid>
      ),
      bulk: [],
    }),
    verification: () => ({
      columns: [
        idCol, userCol, planCol, amountCol,
        { key: 'ref', label: 'Method / UTR', render: (t) => <span className="block leading-tight">{t.method}<span className="block font-mono text-[11px] text-gray-500">{t.gatewayRef}</span></span>, sort: (t) => t.method, csv: (t) => `${t.method} ${t.gatewayRef}` },
        { key: 'proof', label: 'Proof', csv: (t) => t.proof, render: (t) => (
          <Button size="sm" variant="ghost" icon={FileImage} onClick={() => setProof(t)}>
            View
          </Button>
        ) },
        dateCol,
        { key: 'decide', label: 'Action', csv: false, render: (t) =>
          manual(t) ? (
            <Decide yes={['Approve', Check, () => approvePayments([t])]} no={['Reject', X, () => rejectPayments([t])]} />
          ) : (
            <StatusBadge status={t.status} />
          ),
        },
      ],
      tabs: [
        { id: 'pending', label: 'Pending Verification', match: (t) => manual(t) && t.review !== 'needs_review' },
        { id: 'review', label: 'Needs Review', match: (t) => manual(t) && t.review === 'needs_review' },
        { id: 'done', label: 'Verified / Rejected', match: (t) => !manual(t) },
      ],
      stats: null,
      bulk: [
        { label: 'Approve', icon: Check, variant: 'primary', onClick: (ids) => approvePayments(pick(ids).filter(manual)) },
        { label: 'Reject', icon: X, variant: 'danger-outline', onClick: (ids) => rejectPayments(pick(ids).filter(manual)) },
      ],
    }),
    failed: () => ({
      columns: [
        idCol, userCol, planCol, amountCol, dateCol,
        { key: 'reason', label: 'Reason', render: (t) => (t.status === 'failed' ? t.failureReason : t.retriedAt ? `Link sent ${dateTime(t.retriedAt)}` : 'Awaiting payment'), csv: (t) => t.failureReason ?? '' },
        statusCol,
        { key: 'decide', label: 'Action', csv: false, render: (t) => (
          <Decide yes={['Mark as paid', Check, () => approvePayments([t])]} no={['Send payment link', RefreshCw, () => retryPayments([t.id])]} neutral />
        ) },
      ],
      tabs: [
        { id: 'failed', label: 'Failed', match: (t) => t.status === 'failed' },
        { id: 'pending', label: 'Pending', match: (t) => t.status === 'pending' },
      ],
      stats: (
        <StatGrid className="sm:grid-cols-3">
          <StatCard label="Failed Payments" value={fmt(rows.filter((t) => t.status === 'failed').length)} icon={XCircle} tone="red" />
          <StatCard label="Pending Payments" value={fmt(rows.filter((t) => t.status === 'pending').length)} icon={Clock} tone="amber" />
          <StatCard label="Amount at Risk" value={inrShort(rows.reduce((a, t) => a + t.amount, 0))} icon={AlertTriangle} tone="orange" hint="could be recovered" />
        </StatGrid>
      ),
      bulk: [{ label: 'Send Payment Links', icon: Send, onClick: retryPayments }],
    }),
    refunds: () => ({
      columns: [
        { ...idCol, label: 'Transaction ID' }, userCol, planCol, amountCol,
        { key: 'reason', label: 'Reason', render: (t) => <span className="block leading-tight">{t.refund.reason}<span className="block text-xs text-gray-500">Raised by {t.refund.by === 'admin' ? 'admin' : 'user'}</span></span>, sort: (t) => t.refund.reason, csv: (t) => t.refund.reason },
        { key: 'requested', label: 'Requested On', render: (t) => date(t.refund.requestedAt), sort: (t) => t.refund.requestedAt, csv: (t) => dateTime(t.refund.requestedAt) },
        { key: 'rstatus', label: 'Refund Status', render: (t) => <StatusBadge status={t.refund.status === 'requested' ? 'pending' : t.refund.status} />, sort: (t) => t.refund.status, csv: (t) => t.refund.status },
        { key: 'decide', label: 'Action', csv: false, render: (t) =>
          t.refund.status === 'requested' ? (
            <Decide yes={['Process refund', Check, () => processRefunds([t])]} no={['Reject refund', X, () => rejectRefunds([t])]} />
          ) : (
            <span className="text-xs text-gray-500">{t.refund.processedAt ? dateTime(t.refund.processedAt) : '—'}</span>
          ),
        },
      ],
      tabs: [
        { id: 'requested', label: 'Requested', match: (t) => t.refund.status === 'requested' },
        { id: 'processed', label: 'Processed', match: (t) => t.refund.status === 'processed' },
        { id: 'rejected', label: 'Rejected', match: (t) => t.refund.status === 'rejected' },
        { id: 'all', label: 'All' },
      ],
      stats: (
        <StatGrid className="sm:grid-cols-3">
          <StatCard label="Refund Requests" value={fmt(rows.filter((t) => t.refund.status === 'requested').length)} icon={Clock} tone="amber" />
          <StatCard label="Refunded Amount" value={inrShort(rows.filter((t) => t.refund.status === 'processed').reduce((a, t) => a + t.amount, 0))} icon={Undo2} tone="violet" />
          <StatCard label="Rejected" value={fmt(rows.filter((t) => t.refund.status === 'rejected').length)} icon={XCircle} tone="red" />
        </StatGrid>
      ),
      bulk: [
        { label: 'Process Refunds', icon: Check, variant: 'primary', onClick: (ids) => processRefunds(pick(ids).filter((t) => t.refund?.status === 'requested')) },
        { label: 'Reject', icon: X, variant: 'danger-outline', onClick: (ids) => rejectRefunds(pick(ids).filter((t) => t.refund?.status === 'requested')) },
      ],
    }),
  }[mode]()

  const [title, subtitle] = titles[mode]
  return (
    <>
      <ListPage
        title={title}
        subtitle={subtitle}
        crumbs={[['Dashboard', '/admin'], ['Transactions', mode === 'all' ? undefined : '/admin/transactions'], mode !== 'all' && [title]].filter(Boolean)}
        noun={mode === 'refunds' ? 'refunds' : 'transactions'}
        exportName={mode === 'all' ? 'transactions' : `transactions-${mode}`}
        rows={rows}
        dateField="createdAt"
        tabs={config.tabs}
        tabVariant="underline"
        stats={config.stats}
        searchPlaceholder="Search by transaction ID, user, mobile, reference…"
        searchText={(t) => `${t.id} ${t.gatewayRef} ${userOf(t)?.name ?? ''} ${userOf(t)?.phone ?? ''} ${userOf(t)?.id ?? ''}`}
        filters={[
          { key: 'method', label: 'Payment Method', options: [...paymentMethods, 'Manual (Admin)'], quick: true },
          { key: 'plan', label: 'Plan', options: db.plans.map((p) => [p.id, p.name]), quick: mode === 'all', match: (t, v) => t.planId === v },
          { key: 'role', label: 'User Type', options: [['farmer', 'Farmer'], ['buyer', 'Buyer']], match: (t, v) => userOf(t)?.role === v },
          { key: 'amount', label: 'Amount', options: [['lt500', 'Below ₹500'], ['500-1000', '₹500 – ₹1,000'], ['gt1000', 'Above ₹1,000']], match: (t, v) => (v === 'lt500' ? t.amount < 500 : v === 'gt1000' ? t.amount > 1000 : t.amount >= 500 && t.amount <= 1000) },
          ...(mode === 'failed' ? [{ key: 'reason', label: 'Failure Reason', options: [...new Set(rows.map((t) => t.failureReason).filter(Boolean))], match: (t, v) => t.failureReason === v }] : []),
        ]}
        bulkActions={config.bulk.length ? config.bulk : undefined}
        columns={config.columns}
      />
      {proof && (
        <ProofDialog
          txn={proof}
          user={userOf(proof)}
          plan={plans.get(proof.planId)}
          onClose={() => setProof(null)}
          onFlag={manual(proof) && proof.review !== 'needs_review' ? () => markNeedsReview(proof) : null}
        />
      )}
    </>
  )
}
