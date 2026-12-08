import { useState } from 'react'
import { CalendarClock, IndianRupee, Receipt, RefreshCw, Undo2 } from 'lucide-react'
import { useDb } from '../../lib/db.js'
import { downloadCsv } from '../../lib/csv.js'
import { fmt, inr, inrShort, percent } from '../../lib/format.js'
import { SERIES } from '../../lib/chartColors.js'
import { useParam } from '../../lib/useParam.js'
import { Button, Card, PageHeader } from '../../ui/basics.jsx'
import { BarChart, Donut } from '../../ui/charts.jsx'
import { DataTable } from '../../ui/DataTable.jsx'
import { Select } from '../../ui/Form.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'

const monthKey = (value) => {
  const d = new Date(value)
  return d.getFullYear() * 12 + d.getMonth()
}

// Subscription revenue (PS05): month by month, split into new purchases and renewals.
export default function SubscriptionRevenue() {
  const db = useDb()
  const [now] = useState(() => Date.now())
  const [monthsParam, setMonths] = useParam('months', '12')
  const months = Number(monthsParam) || 12
  const current = monthKey(now)
  const first = current - months + 1
  const keys = Array.from({ length: months }, (_, i) => first + i)
  const label = (key) => new Date(Math.floor(key / 12), key % 12, 1).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })

  const subs = new Map(db.subscriptions.map((s) => [s.id, s]))
  const users = new Map(db.users.map((u) => [u.id, u]))
  const paid = db.transactions.filter((t) => t.status === 'successful' && monthKey(t.createdAt) >= first)
  const refunded = db.transactions.filter((t) => t.status === 'refunded' && monthKey(t.createdAt) >= first)
  const isRenewal = (t) => Boolean(subs.get(t.subscriptionId)?.renewedFrom)
  const series = (match) => keys.map((k) => paid.filter((t) => monthKey(t.createdAt) === k && match(t)).reduce((a, t) => a + t.amount, 0))
  const total = paid.reduce((a, t) => a + t.amount, 0)
  const renewalRevenue = paid.filter(isRenewal).reduce((a, t) => a + t.amount, 0)
  const thisMonth = paid.filter((t) => monthKey(t.createdAt) === current).reduce((a, t) => a + t.amount, 0)
  const lastMonth = db.transactions.filter((t) => t.status === 'successful' && monthKey(t.createdAt) === current - 1).reduce((a, t) => a + t.amount, 0)
  const upcoming = db.subscriptions.filter((s) => s.status === 'active' && s.autoRenew && new Date(s.end) - now < 30 * 86400000 && new Date(s.end) > now)
  const upcomingValue = upcoming.reduce((a, s) => a + (db.plans.find((p) => p.id === s.planId)?.price ?? s.amount), 0)

  const byRole = { farmer: 0, buyer: 0 }
  for (const t of paid) byRole[users.get(t.userId)?.role === 'buyer' ? 'buyer' : 'farmer'] += t.amount

  const planRows = db.plans
    .map((p) => {
      const txns = paid.filter((t) => t.planId === p.id)
      const revenue = txns.reduce((a, t) => a + t.amount, 0)
      return { id: p.id, name: p.name, sold: txns.length, renewals: txns.filter(isRenewal).length, revenue, share: total ? revenue / total : 0, avg: txns.length ? revenue / txns.length : 0 }
    })
    .filter((r) => r.sold)
    .sort((a, b) => b.revenue - a.revenue)

  return (
    <div>
      <PageHeader
        title="Subscription Revenue"
        subtitle="Money earned from plan purchases and renewals."
        crumbs={[['Dashboard', '/admin'], ['Plans & Subscriptions', '/admin/plans'], ['Revenue']]}
        actions={
          <>
            <Select aria-label="Period" className="w-44" options={[['6', 'Last 6 months'], ['12', 'Last 12 months']]} value={String(months)} onChange={(e) => setMonths(e.target.value === '12' ? '' : e.target.value)} />
            <Button
              variant="secondary"
              onClick={() =>
                downloadCsv(
                  'subscription-revenue',
                  [
                    { label: 'Month', value: (r) => r.month },
                    { label: 'New (₹)', value: (r) => r.fresh },
                    { label: 'Renewals (₹)', value: (r) => r.renewal },
                    { label: 'Total (₹)', value: (r) => r.fresh + r.renewal },
                  ],
                  keys.map((k, i) => ({ month: label(k), fresh: series((t) => !isRenewal(t))[i], renewal: series(isRenewal)[i] })),
                )
              }
            >
              Export
            </Button>
          </>
        }
      />

      <StatGrid className="mb-5 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label={`Revenue (${months} months)`} value={inrShort(total)} icon={IndianRupee} />
        <StatCard label="This Month" value={inrShort(thisMonth)} icon={Receipt} tone="blue" delta={lastMonth ? ((thisMonth - lastMonth) / lastMonth) * 100 : null} deltaLabel="vs last month" />
        <StatCard label="From Renewals" value={percent(renewalRevenue, total)} icon={RefreshCw} tone="violet" hint={inrShort(renewalRevenue)} />
        <StatCard label="Due in 30 days" value={inrShort(upcomingValue)} icon={CalendarClock} tone="amber" hint={`${fmt(upcoming.length)} auto-renewals`} to="/admin/subscriptions?tab=expiring" />
        <StatCard label="Refunded" value={inrShort(refunded.reduce((a, t) => a + t.amount, 0))} icon={Undo2} tone="red" hint={`${fmt(refunded.length)} payments`} to="/admin/transactions/refunds" />
      </StatGrid>

      <div className="mb-4 grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card title="Monthly Revenue" subtitle="New purchases and renewals">
          <BarChart
            title="Monthly subscription revenue"
            format={inr}
            yFormat={inrShort}
            labels={keys.map(label)}
            series={[
              { name: 'New', color: SERIES.green, values: series((t) => !isRenewal(t)) },
              { name: 'Renewals', color: SERIES.blue, values: series(isRenewal) },
            ]}
          />
        </Card>
        <Card title="By User Type">
          <Donut
            title="Revenue by user type"
            format={inrShort}
            center={{ value: inrShort(total), label: 'Total' }}
            items={[
              { label: 'Farmers', value: byRole.farmer, color: SERIES.green },
              { label: 'Buyers', value: byRole.buyer, color: SERIES.blue },
            ]}
          />
        </Card>
      </div>

      <Card title="Plan-wise Revenue" bodyClass="pt-1">
        <DataTable
          noun="plans"
          rows={planRows}
          initialSort={{ key: 'revenue', dir: 'desc' }}
          columns={[
            { key: 'name', label: 'Plan', render: (r) => <span className="font-semibold text-gray-900">{r.name}</span>, sort: (r) => r.name },
            { key: 'sold', label: 'Purchases', render: (r) => fmt(r.sold), sort: (r) => r.sold, align: 'right' },
            { key: 'renewals', label: 'Renewals', render: (r) => fmt(r.renewals), sort: (r) => r.renewals, align: 'right' },
            { key: 'avg', label: 'Avg. Value', render: (r) => inr(r.avg), sort: (r) => r.avg, align: 'right' },
            { key: 'revenue', label: 'Revenue', render: (r) => <span className="font-semibold">{inr(r.revenue)}</span>, sort: (r) => r.revenue, align: 'right' },
            {
              key: 'share', label: 'Share', sort: (r) => r.share,
              render: (r) => (
                <span className="flex items-center gap-2">
                  <span className="h-2 w-24 overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
                    <span className="block h-full rounded-full bg-green-600" style={{ width: `${r.share * 100}%` }} />
                  </span>
                  {(r.share * 100).toFixed(1)}%
                </span>
              ),
            },
          ]}
        />
      </Card>
    </div>
  )
}
