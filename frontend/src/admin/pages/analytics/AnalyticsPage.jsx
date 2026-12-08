import { useMemo } from 'react'
import {
  Activity, BadgeCheck, CheckCircle2, Clock, Crown, Eye, Handshake, IndianRupee, Leaf, Lightbulb, MessageCircle, Percent, Receipt, RefreshCw,
  ShoppingBasket, Sprout, Store, Tractor, TrendingUp, Users, WalletCards, XCircle,
} from 'lucide-react'
import { ORDER, SERIES } from '../../lib/chartColors.js'
import { useDb } from '../../lib/db.js'
import { countBy, cropImage, cropName, cumulative, perSpan, previousWindow, subscriptionStatus, sumBy, topEntries, within } from '../../lib/derive.js'
import { change, fmt, inr, inrShort, percent } from '../../lib/format.js'
import { loginEvents, recentActivity } from '../../lib/metrics.js'
import { useParam } from '../../lib/useParam.js'
import { Card, PageHeader } from '../../ui/basics.jsx'
import { BarChart, Donut, Funnel, HBarList, LineChart } from '../../ui/charts.jsx'
import { DataTable } from '../../ui/DataTable.jsx'
import { Select } from '../../ui/Form.jsx'
import { StatCard } from '../../ui/StatCard.jsx'
import { Timeline } from '../../ui/Timeline.jsx'

const rangeOptions = [
  ['7', 'Last 7 Days'],
  ['30', 'Last 30 Days'],
  ['90', 'Last 90 Days'],
]
const groupsFor = { 7: 7, 30: 10, 90: 13 }

const titles = {
  overview: ['Analytics Overview', 'Key platform metrics and performance summary.'],
  users: ['User Analytics', 'User growth, activity and engagement insights.'],
  crops: ['Crop Listing Analytics', 'Crop listings growth, demand and price insights.'],
  requirements: ['Buyer Requirement Analytics', 'Demand, response and fulfilment insights.'],
  connections: ['Connection Analytics', 'Farmer–buyer connections and engagement.'],
  revenue: ['Transaction Analytics', 'Payments, revenue and subscription income.'],
  subscriptions: ['Subscription Analytics', 'Plan performance, conversions and revenue.'],
  performance: ['Platform Performance', 'Overall engagement and operational metrics.'],
}

function Insights({ items }) {
  return (
    <Card title="Key Insights">
      <ul className="space-y-3">
        {items.filter(Boolean).map((text) => (
          <li key={text} className="flex gap-2 text-sm text-gray-700">
            <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
            {text}
          </li>
        ))}
      </ul>
    </Card>
  )
}

const Grid = ({ children, cols = 'lg:grid-cols-2' }) => <div className={`mb-4 grid gap-4 ${cols}`}>{children}</div>
const Stats = ({ children }) => <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{children}</div>

// Pass `section` for one of the analytics screens; `crumbs` when shown inside a module.
export default function AnalyticsPage({ section = 'overview', crumbs }) {
  const db = useDb()
  const [rangeParam, setRange] = useParam('days', '30')
  const days = Number(rangeParam) || 30
  const groups = groupsFor[days] ?? 10
  const deltaLabel = `vs previous ${days} days`
  const [title, subtitle] = titles[section]

  const base = useMemo(() => {
    const farmers = db.users.filter((u) => u.role === 'farmer')
    const buyers = db.users.filter((u) => u.role === 'buyer')
    const paid = db.transactions.filter((t) => t.status === 'successful')
    return { farmers, buyers, paid }
  }, [db])

  const period = (records, field = 'createdAt') => [within(records, days, field), previousWindow(records, days, field)]
  const span = (records, field, value) => perSpan(records, days, groups, field, value)

  let body = null

  if (section === 'overview') {
    const [newUsers, prevUsers] = period(db.users, 'joinedAt')
    const [txns, prevTxns] = period(db.transactions)
    const [conns, prevConns] = period(db.connections)
    const growth = ['users', 'farmers', 'buyers'].map((k) => cumulative(k === 'users' ? db.users : base[k], days, groups, 'joinedAt'))
    const topCrop = topEntries(countBy(db.listings, 'crop'), 1)[0]
    body = (
      <>
        <Stats>
          <StatCard label="Total Users" value={fmt(db.users.length)} icon={Users} delta={change(newUsers.length, prevUsers.length)} deltaLabel={`new users ${deltaLabel}`} />
          <StatCard label="Active Farmers" value={fmt(base.farmers.filter((u) => u.status === 'active').length)} icon={Tractor} />
          <StatCard label="Active Buyers" value={fmt(base.buyers.filter((u) => u.status === 'active').length)} icon={Store} tone="blue" />
          <StatCard label="Transactions" value={fmt(txns.length)} icon={Receipt} tone="amber" delta={change(txns.length, prevTxns.length)} deltaLabel={deltaLabel} />
        </Stats>
        <Grid cols="lg:grid-cols-[2fr_1fr]">
          <Card title="Platform Growth" subtitle="Total registered accounts">
            <LineChart
              title="Platform growth"
              labels={growth[0].labels}
              series={[
                { name: 'Farmers', color: SERIES.green, values: growth[1].values },
                { name: 'Buyers', color: SERIES.blue, values: growth[2].values },
              ]}
            />
          </Card>
          <Insights
            items={[
              `${fmt(newUsers.length)} new users joined in the last ${days} days (${change(newUsers.length, prevUsers.length) >= 0 ? 'up' : 'down'} ${Math.abs(change(newUsers.length, prevUsers.length) ?? 0).toFixed(1)}%).`,
              `${fmt(txns.filter((t) => t.status === 'successful').length)} successful payments worth ${inrShort(txns.filter((t) => t.status === 'successful').reduce((s, t) => s + t.amount, 0))}.`,
              `${fmt(conns.length)} farmer–buyer connections (${change(conns.length, prevConns.length) >= 0 ? '+' : ''}${(change(conns.length, prevConns.length) ?? 0).toFixed(1)}%).`,
              topCrop && `Most listed crop: ${cropName(topCrop[0])} (${percent(topCrop[1], db.listings.length, 0)} of listings).`,
            ]}
          />
        </Grid>
        <Grid cols="lg:grid-cols-3">
          <Card title="New Listings vs Requirements">
            <BarChart
              title="New listings and requirements"
              labels={span(db.listings).labels}
              series={[
                { name: 'Listings', color: SERIES.green, values: span(db.listings).values },
                { name: 'Requirements', color: SERIES.blue, values: span(db.requirements).values },
              ]}
            />
          </Card>
          <Card title="Revenue Trend">
            <LineChart title="Revenue" area labels={span(base.paid).labels} format={inr} yFormat={inrShort} series={[{ name: 'Revenue', color: SERIES.blue, values: span(base.paid, 'createdAt', (t) => t.amount).values }]} />
          </Card>
          <Card title="Users by Type">
            <Donut
              title="Users by type"
              items={[
                { label: 'Farmers', value: base.farmers.length, color: SERIES.green },
                { label: 'Buyers', value: base.buyers.length, color: SERIES.blue },
              ]}
            />
          </Card>
        </Grid>
      </>
    )
  }

  if (section === 'users') {
    const [newUsers, prevUsers] = period(db.users, 'joinedAt')
    const logins = loginEvents(db)
    const [activeNow, activeBefore] = period(logins, 'at')
    const activeCount = new Set(activeNow.map((l) => l.userId)).size
    const bySource = countBy(db.users, 'source')
    body = (
      <>
        <Stats>
          <StatCard label="Total Users" value={fmt(db.users.length)} icon={Users} />
          <StatCard label="New Users" value={fmt(newUsers.length)} icon={TrendingUp} tone="teal" delta={change(newUsers.length, prevUsers.length)} deltaLabel={deltaLabel} />
          <StatCard label="Active Users" value={fmt(activeCount)} icon={Activity} tone="blue" delta={change(activeCount, new Set(activeBefore.map((l) => l.userId)).size)} deltaLabel={deltaLabel} hint={`${percent(activeCount, db.users.length)} of all users`} />
          <StatCard label="Verified Users" value={percent(db.users.filter((u) => u.verified).length, db.users.length)} icon={BadgeCheck} tone="violet" />
        </Stats>
        <Grid cols="lg:grid-cols-[2fr_1fr]">
          <Card title="New Registrations" subtitle="Farmers and buyers per period">
            <BarChart
              title="New registrations"
              labels={span(db.users, 'joinedAt').labels}
              series={[
                { name: 'Farmers', color: SERIES.green, values: span(base.farmers, 'joinedAt').values },
                { name: 'Buyers', color: SERIES.blue, values: span(base.buyers, 'joinedAt').values },
              ]}
            />
          </Card>
          <Card title="Users by Type">
            <Donut
              title="Users by type"
              items={[
                { label: 'Farmers', value: base.farmers.length, color: SERIES.green },
                { label: 'Buyers', value: base.buyers.length, color: SERIES.blue },
              ]}
            />
          </Card>
        </Grid>
        <Grid cols="lg:grid-cols-3">
          <Card title="Users by District">
            <HBarList title="Users by district" items={topEntries(countBy(db.users, 'district'), 6).map(([label, value]) => ({ label, value }))} />
          </Card>
          <Card title="Registration Source">
            <Donut
              title="Registration source"
              items={[
                ['android', 'Android App'],
                ['web', 'Web'],
                ['ios', 'iOS App'],
                ['admin', 'Admin'],
              ].map(([id, label], i) => ({ label, value: bySource.get(id) ?? 0, color: ORDER[i] }))}
            />
          </Card>
          <Card title="Daily Active Users">
            <LineChart title="Daily active users" area labels={span(logins, 'at').labels} series={[{ name: 'Sign-ins', color: SERIES.green, values: span(logins, 'at').values }]} />
          </Card>
        </Grid>
      </>
    )
  }

  if (section === 'crops') {
    const [newListings, prevListings] = period(db.listings)
    const active = db.listings.filter((l) => l.status === 'active')
    const topCrops = topEntries(countBy(db.listings, 'crop'), 6)
    const byDistrict = topEntries(countBy(db.listings, 'district'), 5)
    const other = db.listings.length - byDistrict.reduce((s, [, v]) => s + v, 0)
    const views = sumBy(db.listings, 'crop', (l) => l.views)
    const inquiries = sumBy(db.listings, 'crop', (l) => l.inquiries)
    const conns = countBy(db.connections, 'crop')
    const performance = topEntries(countBy(db.listings, 'crop'), 12).map(([crop, listings]) => ({
      id: crop, crop, listings, views: views.get(crop) ?? 0, inquiries: inquiries.get(crop) ?? 0, connections: conns.get(crop) ?? 0,
      price: Math.round(db.listings.filter((l) => l.crop === crop).reduce((s, l) => s + l.price, 0) / listings),
      unit: db.listings.find((l) => l.crop === crop)?.unit,
    }))
    body = (
      <>
        <Stats>
          <StatCard label="Total Listings" value={fmt(db.listings.length)} icon={Leaf} delta={change(newListings.length, prevListings.length)} deltaLabel={`new ${deltaLabel}`} />
          <StatCard label="Active Listings" value={fmt(active.length)} icon={Sprout} tone="teal" />
          <StatCard label="Total Views" value={fmt(db.listings.reduce((s, l) => s + l.views, 0))} icon={Eye} tone="blue" />
          <StatCard label="Top Crop" value={cropName(topCrops[0]?.[0])} icon={Crown} tone="amber" hint={`${fmt(topCrops[0]?.[1] ?? 0)} listings`} />
        </Stats>
        <Grid cols="lg:grid-cols-[2fr_1fr]">
          <Card title="Listings Trend">
            <LineChart title="New listings" area labels={span(db.listings).labels} series={[{ name: 'Listings', color: SERIES.green, values: span(db.listings).values }]} />
          </Card>
          <Card title="Top Crops by Listings">
            <HBarList title="Top crops" items={topCrops.map(([id, value]) => ({ label: cropName(id), value, image: cropImage(id) }))} />
          </Card>
        </Grid>
        <Grid cols="lg:grid-cols-[2fr_1fr]">
          <Card title="Crop Performance" bodyClass="pt-3">
            <DataTable
              noun="crops"
              rows={performance}
              pageSizes={[6, 12]}
              columns={[
                { key: 'crop', label: 'Crop', render: (r) => cropName(r.crop), sort: (r) => cropName(r.crop) },
                { key: 'listings', label: 'Listings', render: (r) => fmt(r.listings), sort: (r) => r.listings, align: 'right' },
                { key: 'views', label: 'Views', render: (r) => fmt(r.views), sort: (r) => r.views, align: 'right' },
                { key: 'inquiries', label: 'Inquiries', render: (r) => fmt(r.inquiries), sort: (r) => r.inquiries, align: 'right' },
                { key: 'connections', label: 'Connections', render: (r) => fmt(r.connections), sort: (r) => r.connections, align: 'right' },
                { key: 'price', label: 'Avg Price', render: (r) => `${inr(r.price)}/${r.unit}`, sort: (r) => r.price, align: 'right' },
              ]}
            />
          </Card>
          <Card title="Listings by District">
            <Donut
              title="Listings by district"
              items={[...byDistrict.map(([label, value], i) => ({ label, value, color: ORDER[i] })), { label: 'Others', value: other, color: '#9ca3af' }]}
            />
          </Card>
        </Grid>
      </>
    )
  }

  if (section === 'requirements') {
    const [newReqs, prevReqs] = period(db.requirements)
    const status = countBy(db.requirements, 'status')
    const closed = status.get('closed') ?? 0
    const fulfilled = db.requirements.filter((q) => q.status === 'closed' && q.responses.length > 0).length
    body = (
      <>
        <Stats>
          <StatCard label="Total Requirements" value={fmt(db.requirements.length)} icon={ShoppingBasket} delta={change(newReqs.length, prevReqs.length)} deltaLabel={`new ${deltaLabel}`} />
          <StatCard label="Open" value={fmt(status.get('open') ?? 0)} icon={Clock} tone="amber" />
          <StatCard label="Matched" value={fmt((status.get('matched') ?? 0) + (status.get('in_progress') ?? 0))} icon={CheckCircle2} tone="teal" />
          <StatCard label="Fulfilment Rate" value={percent(fulfilled, closed || 1)} icon={Percent} tone="violet" hint={`${fmt(closed)} closed`} />
        </Stats>
        <Grid cols="lg:grid-cols-[2fr_1fr]">
          <Card title="Requirements Trend">
            <LineChart title="New requirements" area labels={span(db.requirements).labels} series={[{ name: 'Requirements', color: SERIES.blue, values: span(db.requirements).values }]} />
          </Card>
          <Card title="By Requirement Status">
            <Donut
              title="Requirements by status"
              items={[
                ['open', 'Open'],
                ['matched', 'Matched'],
                ['in_progress', 'In Progress'],
                ['closed', 'Closed'],
              ].map(([id, label], i) => ({ label, value: status.get(id) ?? 0, color: ORDER[i] }))}
            />
          </Card>
        </Grid>
        <Grid cols="lg:grid-cols-3">
          <Card title="Top Crops by Requirements">
            <HBarList title="Top crops by requirements" color={SERIES.blue} items={topEntries(countBy(db.requirements, 'crop'), 5).map(([id, value]) => ({ label: cropName(id), value, image: cropImage(id) }))} />
          </Card>
          <Card title="Top Districts by Requirements">
            <HBarList title="Top districts by requirements" color={SERIES.blue} items={topEntries(countBy(db.requirements, 'district'), 5).map(([label, value]) => ({ label, value }))} />
          </Card>
          <Insights
            items={[
              (() => {
                const [crop, n] = topEntries(countBy(db.requirements, 'crop'), 1)[0] ?? []
                return crop && `${cropName(crop)} has the highest demand (${fmt(n)} requirements).`
              })(),
              (() => {
                const [d, n] = topEntries(countBy(db.requirements, 'district'), 1)[0] ?? []
                return d && `${d} district generates ${percent(n, db.requirements.length)} of total demand.`
              })(),
              `${fmt(newReqs.length)} new requirements in the last ${days} days.`,
              `On average each requirement gets ${(db.requirements.reduce((s, q) => s + q.responses.length, 0) / Math.max(1, db.requirements.length)).toFixed(1)} farmer responses.`,
            ]}
          />
        </Grid>
      </>
    )
  }

  if (section === 'connections') {
    const [newConns, prevConns] = period(db.connections)
    const status = countBy(db.connections, 'status')
    const decided = db.connections.filter((c) => c.status !== 'requested')
    const success = decided.filter((c) => c.status === 'connected' || c.status === 'closed')
    const value = success.reduce((s, c) => s + c.quantity * c.price, 0)
    const byType = countBy(db.connections, 'type')
    body = (
      <>
        <Stats>
          <StatCard label="Total Connections" value={fmt(db.connections.length)} icon={Handshake} delta={change(newConns.length, prevConns.length)} deltaLabel={`new ${deltaLabel}`} />
          <StatCard label="Successful" value={fmt(success.length)} icon={CheckCircle2} tone="teal" />
          <StatCard label="In Discussion" value={fmt(status.get('in_discussion') ?? 0)} icon={MessageCircle} tone="blue" />
          <StatCard label="Conversion Rate" value={percent(success.length, decided.length)} icon={Percent} tone="violet" hint={`Est. trade value ${inrShort(value)}`} />
        </Stats>
        <Grid cols="lg:grid-cols-[2fr_1fr]">
          <Card title="Connections Trend">
            <LineChart title="New connections" area labels={span(db.connections).labels} series={[{ name: 'Connections', color: SERIES.green, values: span(db.connections).values }]} />
          </Card>
          <Card title="By Connection Status">
            <Donut
              title="Connections by status"
              items={[
                ['connected', 'Connected'],
                ['in_discussion', 'In Discussion'],
                ['closed', 'Deal Closed'],
                ['requested', 'Pending'],
                ['cancelled', 'Cancelled'],
              ].map(([id, label], i) => ({ label, value: status.get(id) ?? 0, color: ORDER[i] }))}
            />
          </Card>
        </Grid>
        <Grid cols="lg:grid-cols-3">
          <Card title="Top Crops by Connections">
            <HBarList title="Top crops by connections" items={topEntries(countBy(db.connections, 'crop'), 5).map(([id, v]) => ({ label: cropName(id), value: v, image: cropImage(id) }))} />
          </Card>
          <Card title="By Connection Type">
            <Donut
              title="Connections by type"
              items={[
                ['direct', 'Direct'],
                ['requirement', 'Requirement'],
                ['referral', 'Referral'],
              ].map(([id, label], i) => ({ label, value: byType.get(id) ?? 0, color: ORDER[i] }))}
            />
          </Card>
          <Card title="Connection Funnel">
            <Funnel
              stages={[
                { label: 'Requests', value: db.connections.length },
                { label: 'Accepted', value: decided.filter((c) => c.status !== 'cancelled').length },
                { label: 'In Discussion+', value: success.length + (status.get('in_discussion') ?? 0) },
                { label: 'Successful', value: success.length },
              ]}
            />
            <p className="mt-4 text-sm text-gray-600">
              Average deal size: <strong className="text-gray-900">{(success.reduce((s, c) => s + c.quantity, 0) / Math.max(1, success.length)).toFixed(1)} units</strong>
            </p>
          </Card>
        </Grid>
      </>
    )
  }

  if (section === 'revenue') {
    const [txns, prevTxns] = period(db.transactions)
    const ok = txns.filter((t) => t.status === 'successful')
    const prevOk = prevTxns.filter((t) => t.status === 'successful')
    const revenue = ok.reduce((s, t) => s + t.amount, 0)
    const prevRevenue = prevOk.reduce((s, t) => s + t.amount, 0)
    const settled = txns.filter((t) => t.status !== 'pending')
    const byPlan = sumBy(base.paid, 'planId', (t) => t.amount)
    const byMethod = countBy(ok, 'method')
    body = (
      <>
        <Stats>
          <StatCard label="Revenue" value={inrShort(revenue)} icon={IndianRupee} delta={change(revenue, prevRevenue)} deltaLabel={deltaLabel} />
          <StatCard label="Transactions" value={fmt(txns.length)} icon={Receipt} tone="blue" delta={change(txns.length, prevTxns.length)} deltaLabel={deltaLabel} />
          <StatCard label="Avg. Order Value" value={inr(revenue / Math.max(1, ok.length))} icon={WalletCards} tone="amber" />
          <StatCard label="Success Rate" value={percent(ok.length, settled.length)} icon={CheckCircle2} tone="teal" hint={`${fmt(txns.filter((t) => t.status === 'failed').length)} failed`} />
        </Stats>
        <Grid cols="lg:grid-cols-[2fr_1fr]">
          <Card title="Revenue Trend">
            <LineChart title="Revenue" area labels={span(base.paid).labels} format={inr} yFormat={inrShort} series={[{ name: 'Revenue', color: SERIES.blue, values: span(base.paid, 'createdAt', (t) => t.amount).values }]} />
          </Card>
          <Card title="Revenue by Plan" subtitle="All time">
            <Donut
              title="Revenue by plan"
              format={inrShort}
              items={db.plans
                .filter((p) => byPlan.get(p.id))
                .map((p, i) => ({ label: p.name.replace(' Plan', ''), value: byPlan.get(p.id), color: ORDER[i] }))}
            />
          </Card>
        </Grid>
        <Grid>
          <Card title="Successful vs Failed Payments">
            <BarChart
              title="Successful and failed payments"
              labels={span(db.transactions).labels}
              series={[
                { name: 'Successful', color: SERIES.green, values: span(db.transactions.filter((t) => t.status === 'successful')).values },
                { name: 'Failed', color: SERIES.red, values: span(db.transactions.filter((t) => t.status === 'failed')).values },
              ]}
            />
          </Card>
          <Card title="Payment Methods" subtitle={`Successful payments, last ${days} days`}>
            <HBarList title="Payment methods" color={SERIES.violet} items={[...byMethod.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }))} />
          </Card>
        </Grid>
      </>
    )
  }

  if (section === 'subscriptions') {
    const [subs, prevSubs] = period(db.subscriptions, 'start')
    const states = db.subscriptions.map((s) => subscriptionStatus(s))
    const active = states.filter((s) => s === 'active' || s === 'expiring').length
    const renewals = db.subscriptions.filter((s) => s.renewedFrom).length
    const ended = db.subscriptions.filter((s) => s.status === 'expired' || s.renewedFrom).length
    const byPlan = countBy(db.subscriptions, 'planId')
    const revenue = sumBy(base.paid, 'planId', (t) => t.amount)
    const totalRevenue = [...revenue.values()].reduce((a, b) => a + b, 0)
    const rows = db.plans
      .filter((p) => byPlan.get(p.id) || p.price === 0)
      .map((p) => ({ id: p.id, name: p.name, subscriptions: byPlan.get(p.id) ?? (p.id === 'free' ? db.users.filter((u) => u.planId === 'free').length : 0), revenue: revenue.get(p.id) ?? 0 }))
    body = (
      <>
        <Stats>
          <StatCard label="Total Subscriptions" value={fmt(db.subscriptions.length)} icon={WalletCards} delta={change(subs.length, prevSubs.length)} deltaLabel={`new ${deltaLabel}`} />
          <StatCard label="Active" value={fmt(active)} icon={CheckCircle2} tone="teal" />
          <StatCard label="Expiring Soon" value={fmt(states.filter((s) => s === 'expiring').length)} icon={Clock} tone="amber" hint="within 30 days" />
          <StatCard label="Renewal Rate" value={percent(renewals, ended || 1)} icon={RefreshCw} tone="violet" />
        </Stats>
        <Grid cols="lg:grid-cols-[2fr_1fr]">
          <Card title="Subscriptions Trend">
            <LineChart title="New subscriptions" area labels={span(db.subscriptions, 'start').labels} series={[{ name: 'Subscriptions', color: SERIES.green, values: span(db.subscriptions, 'start').values }]} />
          </Card>
          <Card title="By Plan">
            <Donut title="Subscriptions by plan" items={db.plans.filter((p) => byPlan.get(p.id)).map((p, i) => ({ label: p.name.replace(' Plan', ''), value: byPlan.get(p.id), color: ORDER[i] }))} />
          </Card>
        </Grid>
        <Card title="Plan Performance" subtitle="All time" bodyClass="pt-3">
          <DataTable
            noun="plans"
            rows={rows}
            columns={[
              { key: 'name', label: 'Plan', render: (r) => <span className="font-semibold text-gray-900">{r.name}</span> },
              { key: 'subscriptions', label: 'Subscriptions', render: (r) => fmt(r.subscriptions), align: 'right', sort: (r) => r.subscriptions },
              { key: 'revenue', label: 'Revenue', render: (r) => inr(r.revenue), align: 'right', sort: (r) => r.revenue },
              { key: 'share', label: 'Revenue Share', render: (r) => percent(r.revenue, totalRevenue), align: 'right' },
            ]}
          />
        </Card>
      </>
    )
  }

  if (section === 'performance') {
    const logins = loginEvents(db)
    const [conns] = period(db.connections)
    const [reqs] = period(db.requirements)
    const [txns] = period(base.paid)
    const [listings] = period(db.listings)
    const views = db.listings.reduce((s, l) => s + l.views, 0)
    const inquiries = db.listings.reduce((s, l) => s + l.inquiries, 0)
    body = (
      <>
        <Stats>
          <StatCard label="Listing Views" value={fmt(views)} icon={Eye} />
          <StatCard label="Inquiries" value={fmt(inquiries)} icon={MessageCircle} tone="blue" hint={`${percent(inquiries, views)} of views`} />
          <StatCard label={`Sign-ins (${days} days)`} value={fmt(within(logins, days, 'at').length)} icon={Activity} tone="teal" />
          <StatCard label="Failed Payments" value={fmt(within(db.transactions.filter((t) => t.status === 'failed'), days).length)} icon={XCircle} tone="red" upIsBad />
        </Stats>
        <Grid cols="lg:grid-cols-[2fr_1fr]">
          <Card title="Daily Platform Activity" subtitle="Sign-ins">
            <BarChart title="Sign-ins" labels={span(logins, 'at').labels} series={[{ name: 'Sign-ins', color: SERIES.green, values: span(logins, 'at').values }]} />
          </Card>
          <Card title="Top Actions" subtitle={`Last ${days} days`}>
            <HBarList
              title="Top actions"
              items={[
                { label: 'New listings', value: listings.length },
                { label: 'Connections', value: conns.length },
                { label: 'Requirements', value: reqs.length },
                { label: 'Plan purchases', value: txns.length },
              ].sort((a, b) => b.value - a.value)}
            />
          </Card>
        </Grid>
        <Card title="Recent Activity">
          <Timeline events={recentActivity(db, 20)} />
        </Card>
      </>
    )
  }

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={subtitle}
        crumbs={crumbs ?? [['Dashboard', '/admin'], ['Analytics', section === 'overview' ? undefined : '/admin/analytics'], section !== 'overview' && [title]].filter(Boolean)}
        actions={<Select aria-label="Period" className="w-40" options={rangeOptions} value={String(days)} onChange={(e) => setRange(e.target.value)} />}
      />
      {body}
    </div>
  )
}
