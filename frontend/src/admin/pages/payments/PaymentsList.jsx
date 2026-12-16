import { CircleAlert, IndianRupee, Rocket, WalletCards } from 'lucide-react'
import { dateTime, fmt, inr } from '../../lib/format.js'
import { gatewayLabel, itemLabel, kindOptions, paymentPath, paymentStatuses, paymentStatusOptions, shownStatus, statusLabel } from '../../lib/payments.js'
import { useRows, useServer } from '../../lib/server.js'
import { Pill, StatusBadge } from '../../ui/Badge.jsx'
import { IdLink } from '../../ui/cells.jsx'
import { MoreNote, Notice, UserCell } from '../../ui/Live.jsx'
import { ListPage } from '../../ui/ListPage.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'
import { tableEmpty } from '../../ui/tableEmpty.jsx'

export function PaymentStatus({ status }) {
  const [look, label] = paymentStatuses[status] ?? [status, status]
  return <StatusBadge status={look} label={label} />
}

// How payments are set up right now: the test checkout, Razorpay without keys, or no webhook.
export function GatewayNotice({ summary }) {
  if (!summary) return null
  if (summary.testMode) {
    return (
      <Notice>
        <strong>Test checkout:</strong> payments run on the built-in simulator, so no money is taken. Add the Razorpay keys on the server
        (PAYMENT_GATEWAY=razorpay) to take real payments.
      </Notice>
    )
  }
  if (!summary.available) {
    return (
      <Notice tone="red">
        <strong>Online payment is off:</strong> PAYMENT_GATEWAY is razorpay but RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET is missing, so buyers and farmers cannot pay.
      </Notice>
    )
  }
  if (summary.webhook === false) {
    return (
      <Notice>
        <strong>No Razorpay webhook:</strong> payments made by users who close the page before it finishes are found only when someone checks them. Set
        RAZORPAY_WEBHOOK_SECRET and add the webhook in Razorpay.
      </Notice>
    )
  }
  return null
}

// Every payment for a contact pack or a boost: paid, waiting, failed, abandoned and refunded.
export default function PaymentsList() {
  const result = useRows('/admin/payments/')
  const { data: summary } = useServer('/admin/payments/summary/?days=30')
  const { rows } = result

  return (
    <ListPage
      title="Payments"
      subtitle="Money paid by buyers for contact packs and by farmers for boosts. The price is always set by the server."
      crumbs={[['Dashboard', '/admin'], ['Payments']]}
      noun="payments"
      exportName="payments"
      rows={rows}
      dateField="createdAt"
      tabVariant="underline"
      initialSort={{ key: 'createdAt', dir: 'desc' }}
      empty={tableEmpty(result, 'payments')}
      before={
        <>
          <GatewayNotice summary={summary} />
          <MoreNote more={result.more} />
        </>
      }
      tabs={[
        { id: 'all', label: 'All' },
        { id: 'paid', label: 'Paid', match: (p) => p.status === 'paid' },
        { id: 'waiting', label: 'Waiting', match: (p) => p.status === 'created' },
        { id: 'failed', label: 'Failed', match: (p) => shownStatus(p) === 'failed' },
        { id: 'cancelled', label: 'Cancelled', match: (p) => shownStatus(p) === 'cancelled' },
        { id: 'abandoned', label: 'Abandoned', match: (p) => p.status === 'abandoned' },
        { id: 'refunded', label: 'Refunded', match: (p) => p.status === 'refunded' },
      ]}
      stats={
        <StatGrid>
          <StatCard
            label="Net Revenue"
            value={inr(summary?.net ?? 0)}
            icon={IndianRupee}
            tone="orange"
            hint={summary ? `${inr(summary.received)} received · ${inr(summary.refunded)} refunded (30 days)` : undefined}
          />
          <StatCard label="From Packs" value={inr(summary?.packs ?? 0)} icon={WalletCards} hint={summary?.testValue ? `${inr(summary.testValue)} in test payments` : 'last 30 days'} />
          <StatCard label="From Boosts" value={inr(summary?.boosts ?? 0)} icon={Rocket} tone="amber" hint="last 30 days" />
          <StatCard
            label="Not Completed"
            value={fmt((summary?.failed ?? 0) + (summary?.abandoned ?? 0))}
            icon={CircleAlert}
            tone="red"
            to="?tab=failed"
            hint={summary ? `${fmt(summary.failed)} failed · ${fmt(summary.abandoned)} abandoned` : undefined}
          />
        </StatGrid>
      }
      searchPlaceholder="Search name, mobile, order or payment ID, listing…"
      searchText={(p) => `${p.id} #${p.id} ${p.user?.name ?? ''} ${p.user?.phone ?? ''} ${p.orderId} ${p.paymentId} ${p.listingTitle} ${itemLabel(p)}`}
      filters={[
        { key: 'kind', label: 'Type', options: kindOptions, quick: true },
        { key: 'test', label: 'Money', options: [['real', 'Real payments'], ['test', 'Test payments']], quick: true, match: (p, v) => p.test === (v === 'test') },
        { key: 'role', label: 'Paid By', options: [['buyer', 'Buyers'], ['farmer', 'Farmers']], match: (p, v) => p.user?.role === v },
        { key: 'status', label: 'Status', options: paymentStatusOptions, match: (p, v) => shownStatus(p) === v },
      ]}
      exportColumns={[
        { label: 'Payment', value: (p) => p.id },
        { label: 'Started', value: (p) => dateTime(p.createdAt) },
        { label: 'Paid at', value: (p) => (p.paidAt ? dateTime(p.paidAt) : '') },
        { label: 'Paid by', value: (p) => p.user?.name },
        { label: 'Mobile', value: (p) => p.user?.phone },
        { label: 'Item', value: (p) => itemLabel(p) },
        { label: 'Listing', value: (p) => p.listingTitle },
        { label: 'Amount (₹)', value: (p) => p.amount },
        { label: 'Test', value: (p) => (p.test ? 'Yes' : 'No') },
        { label: 'Gateway', value: (p) => gatewayLabel(p.gateway) },
        { label: 'Order ID', value: (p) => p.orderId },
        { label: 'Payment ID', value: (p) => p.paymentId },
        { label: 'Status', value: statusLabel },
        { label: 'Refunded at', value: (p) => (p.refundedAt ? dateTime(p.refundedAt) : '') },
        { label: 'Refund note', value: (p) => p.refundNote },
      ]}
      columns={[
        { key: 'id', label: 'Payment', render: (p) => <IdLink to={paymentPath(p)}>#{p.id}</IdLink>, sort: (p) => p.id },
        { key: 'createdAt', label: 'Date', render: (p) => dateTime(p.paidAt ?? p.createdAt), sort: (p) => p.paidAt ?? p.createdAt },
        { key: 'user', label: 'Paid By', render: (p) => <UserCell user={p.user} />, sort: (p) => p.user?.name ?? '' },
        {
          key: 'item', label: 'Item', sort: (p) => itemLabel(p),
          render: (p) => (
            <span className="block max-w-xs whitespace-normal">
              <span className="font-medium text-gray-900">{itemLabel(p)}</span>
              {p.listingTitle && <span className="block truncate text-xs text-gray-500">{p.listingTitle}</span>}
            </span>
          ),
        },
        {
          key: 'amount', label: 'Amount', align: 'right', sort: (p) => p.amount,
          render: (p) => (
            <span className="whitespace-nowrap">
              {p.test && (
                <span className="mr-1.5">
                  <Pill tone="amber">Test</Pill>
                </span>
              )}
              <span className={`font-semibold ${p.status === 'refunded' ? 'text-gray-400 line-through' : 'text-gray-900'}`}>{inr(p.amount)}</span>
            </span>
          ),
        },
        { key: 'status', label: 'Status', render: (p) => <PaymentStatus status={shownStatus(p)} />, sort: shownStatus },
      ]}
    />
  )
}
