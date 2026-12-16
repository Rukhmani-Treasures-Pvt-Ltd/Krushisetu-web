import { Coins, IndianRupee, ShoppingCart, Unlock } from 'lucide-react'
import { Link } from 'react-router'
import { dateTime, fmt, inr } from '../../lib/format.js'
import { creditReasonLabels } from '../../lib/live.js'
import { useRows, useServer } from '../../lib/server.js'
import { Pill } from '../../ui/Badge.jsx'
import { MoreNote, Notice, UserCell } from '../../ui/Live.jsx'
import { tableEmpty } from '../../ui/tableEmpty.jsx'
import { ListPage } from '../../ui/ListPage.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'
import { creditColumns } from '../../ui/creditColumns.jsx'

const reasonTones = { pack: 'green', unlock: 'blue', staff: 'violet', refund: 'red' }

// Contact credit history: packs bought, numbers unlocked and changes made by staff.
export default function TransactionsList() {
  const result = useRows('/admin/credits/')
  const { data: stats } = useServer('/admin/stats/')
  const { rows } = result
  const packs = rows.filter((e) => e.reason === 'pack')

  return (
    <ListPage
      title="Transactions"
      subtitle="Every change to buyers' contact credits."
      crumbs={[['Dashboard', '/admin'], ['Transactions']]}
      noun="entries"
      exportName="credit-history"
      rows={rows}
      dateField="createdAt"
      initialSort={{ key: 'createdAt', dir: 'desc' }}
      empty={tableEmpty(result, 'transactions')}
      before={
        <>
          {stats?.testMode && (
            <Notice>
              <strong>Payments run on the test checkout.</strong> Packs bought now are marked Test and no money is collected. The money itself is under{' '}
              <Link to="/admin/payments" className="font-semibold underline">
                Payments
              </Link>
              .
            </Notice>
          )}
          <MoreNote more={result.more} />
        </>
      }
      tabs={[
        { id: 'all', label: 'All' },
        { id: 'pack', label: 'Packs Bought', match: (e) => e.reason === 'pack' },
        { id: 'unlock', label: 'Numbers Unlocked', match: (e) => e.reason === 'unlock' },
        { id: 'staff', label: 'Staff Changes', match: (e) => e.reason === 'staff' },
        { id: 'refund', label: 'Refunds', match: (e) => e.reason === 'refund' },
      ]}
      stats={
        <StatGrid>
          <StatCard label="Money Received" value={inr(stats?.packs.revenue ?? 0)} icon={IndianRupee} tone="orange" hint={stats?.testMode ? 'test mode: ₹0 collected' : 'from contact packs'} />
          <StatCard label="Packs Bought" value={fmt(stats?.packs.purchases ?? packs.length)} icon={ShoppingCart} hint={stats?.packs.testPurchases ? `${fmt(stats.packs.testPurchases)} in test mode` : undefined} />
          <StatCard label="Credits Sold" value={fmt(stats?.packs.creditsSold ?? 0)} icon={Coins} tone="amber" />
          <StatCard label="Credits Used" value={fmt(stats?.creditsUsed ?? 0)} icon={Unlock} tone="blue" hint="numbers unlocked" />
        </StatGrid>
      }
      searchPlaceholder="Search buyer, mobile number, pack, note…"
      searchText={(e) => `${e.buyer?.name} ${e.buyer?.phone} ${e.pack} ${e.note} ${e.createdBy ?? ''}`}
      filters={[{ key: 'pack', label: 'Pack', options: [['starter', 'Starter'], ['standard', 'Standard'], ['premium', 'Premium']], quick: true }]}
      exportColumns={[
        { label: 'Date', value: (e) => dateTime(e.createdAt) },
        { label: 'Buyer', value: (e) => e.buyer?.name },
        { label: 'Buyer mobile', value: (e) => e.buyer?.phone },
        { label: 'Type', value: (e) => creditReasonLabels[e.reason] },
        { label: 'Change', value: (e) => e.change },
        { label: 'Balance after', value: (e) => e.balanceAfter },
        { label: 'Pack', value: (e) => e.pack },
        { label: 'Paid (₹)', value: (e) => (e.reason === 'pack' ? (e.testMode ? 'test' : e.amountPaid) : '') },
        { label: 'Note', value: (e) => e.note },
        { label: 'By', value: (e) => e.createdBy ?? '' },
      ]}
      columns={[
        creditColumns[0],
        { key: 'buyer', label: 'Buyer', render: (e) => <UserCell user={e.buyer} />, sort: (e) => e.buyer?.name ?? '' },
        { ...creditColumns[1], render: (e) => <Pill tone={reasonTones[e.reason]}>{creditReasonLabels[e.reason] ?? e.reason}</Pill> },
        ...creditColumns.slice(2),
      ]}
    />
  )
}
