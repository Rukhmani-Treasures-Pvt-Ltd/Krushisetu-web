import { useMemo, useState } from 'react'
import {
  ChevronRight, Crown, FileSignature, Handshake, IndianRupee, Leaf, Sprout, Store, Tractor, UserCheck, UserPlus, Users,
} from 'lucide-react'
import { Link } from 'react-router'
import { useDb } from '../lib/db.js'
import { countBy, cropImage, cropName, dayBuckets, perDay, topEntries, within } from '../lib/derive.js'
import { SERIES, ORDER } from '../lib/chartColors.js'
import { change, fmt, inr, inrShort } from '../lib/format.js'
import { activeSubscriptions, distinct, loginEvents, onDay, pendingActions, recentActivity, revenueOf } from '../lib/metrics.js'
import { useAdmin } from '../lib/session.js'
import { Card, ChangeLine } from '../ui/basics.jsx'
import { BarChart, Donut, Funnel, HBarList, LineChart } from '../ui/charts.jsx'
import { Select } from '../ui/Form.jsx'
import { StatCard } from '../ui/StatCard.jsx'
import { Timeline } from '../ui/Timeline.jsx'

const periodOptions = [
  ['7', 'Last 7 Days'],
  ['30', 'Last 30 Days'],
]

function PeriodSelect({ value, onChange, label }) {
  return <Select aria-label={`${label} period`} className="w-36" options={periodOptions} value={value} onChange={(e) => onChange(e.target.value)} />
}

export default function DashboardPage() {
  const db = useDb()
  const admin = useAdmin()
  const [regDays, setRegDays] = useState('7')
  const [listDays, setListDays] = useState('7')
  const [revDays, setRevDays] = useState('7')

  const m = useMemo(() => {
    const farmers = db.users.filter((u) => u.role === 'farmer')
    const buyers = db.users.filter((u) => u.role === 'buyer')
    const logins = loginEvents(db)
    const today = (records, field) => onDay(records, field, 0)
    const yesterday = (records, field) => onDay(records, field, 1)
    const loginsToday = today(logins, 'at')
    const loginsYesterday = yesterday(logins, 'at')
    const paid = db.transactions.filter((t) => t.status === 'successful')
    const connectionsActive = db.connections.filter((c) => c.status !== 'requested' && c.status !== 'cancelled')
    return {
      farmers, buyers, loginsToday,
      cards: [
        { label: 'Total Farmers', value: farmers.length, prev: farmers.length - today(farmers, 'joinedAt').length, icon: Tractor, tone: 'green', to: '/admin/farmers' },
        { label: 'Total Buyers', value: buyers.length, prev: buyers.length - today(buyers, 'joinedAt').length, icon: Store, tone: 'blue', to: '/admin/buyers' },
        { label: 'Active Users Today', value: distinct(loginsToday, 'userId'), prev: distinct(loginsYesterday, 'userId'), icon: Users, tone: 'teal' },
        { label: 'Farmer Logins Today', value: loginsToday.filter((l) => l.role === 'farmer').length, prev: loginsYesterday.filter((l) => l.role === 'farmer').length, icon: UserCheck, tone: 'green' },
        { label: 'Buyer Logins Today', value: loginsToday.filter((l) => l.role === 'buyer').length, prev: loginsYesterday.filter((l) => l.role === 'buyer').length, icon: UserCheck, tone: 'blue' },
      ],
      today: [
        { label: 'New Farmer Registrations', value: today(farmers, 'joinedAt').length, prev: yesterday(farmers, 'joinedAt').length, icon: UserPlus, tone: 'green', to: '/admin/farmers?range=today' },
        { label: 'New Buyer Registrations', value: today(buyers, 'joinedAt').length, prev: yesterday(buyers, 'joinedAt').length, icon: UserPlus, tone: 'blue', to: '/admin/buyers?range=today' },
        { label: 'Crop Listings Today', value: today(db.listings, 'createdAt').length, prev: yesterday(db.listings, 'createdAt').length, icon: Leaf, tone: 'green', to: '/admin/listings?range=today' },
        { label: 'Plan Purchases Today', value: today(paid, 'createdAt').length, prev: yesterday(paid, 'createdAt').length, icon: Crown, tone: 'amber', to: '/admin/transactions?range=today&status=successful' },
        { label: 'Subscription Revenue Today', value: inr(revenueOf(today(paid, 'createdAt'))), raw: revenueOf(today(paid, 'createdAt')), prev: revenueOf(yesterday(paid, 'createdAt')), icon: IndianRupee, tone: 'orange' },
        { label: 'Active Subscriptions', value: activeSubscriptions(db).length, icon: FileSignature, tone: 'red', to: '/admin/subscriptions?tab=active' },
        { label: 'Farmer-Buyer Connections', value: today(connectionsActive, 'createdAt').length, prev: yesterday(connectionsActive, 'createdAt').length, icon: Handshake, tone: 'violet', hint: 'today', to: '/admin/connections' },
      ],
    }
  }, [db])

  // Sign-ins today in two-hour slots.
  const loginTrend = useMemo(() => {
    const slots = Array.from({ length: 12 }, (_, i) => i * 2)
    const labels = slots.map((h) => new Date(2000, 0, 1, h).toLocaleTimeString('en-IN', { hour: 'numeric', hour12: true }))
    const count = (role) => slots.map((h) => m.loginsToday.filter((l) => (!role || l.role === role) && Math.floor(new Date(l.at).getHours() / 2) * 2 === h).length)
    return {
      labels,
      series: [
        { name: 'Farmers', color: SERIES.green, values: count('farmer') },
        { name: 'Buyers', color: SERIES.blue, values: count('buyer') },
      ],
    }
  }, [m])

  const regLabels = dayBuckets(Number(regDays)).map((b) => b.label)
  const listLabels = dayBuckets(Number(listDays)).map((b) => b.label)
  const revLabels = dayBuckets(Number(revDays)).map((b) => b.label)
  const paid = db.transactions.filter((t) => t.status === 'successful')
  const revenue = perDay(paid, Number(revDays), 'createdAt', (t) => t.amount)
  const revenuePrev = revenueOf(within(paid, Number(revDays) * 2)) - revenue.reduce((a, b) => a + b, 0)

  const activeListings = db.listings.filter((l) => l.status === 'active')
  const topCrops = topEntries(countBy(activeListings, 'crop'), 5)
  const topDistricts = topEntries(countBy(activeListings, 'district'), 5)
  const supplyCrops = topCrops.map(([id]) => id)
  const openReqs = db.requirements.filter((q) => q.status !== 'closed')
  const purchases = countBy(within(paid, 30), 'planId')
  const reqConnections = db.connections.filter((c) => c.type === 'requirement')

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-gray-900">Welcome back, {admin.name?.split(' ')[0] || 'Admin'}!</h1>
          <p className="text-sm text-gray-500">Here’s what’s happening on KrushiSetu today.</p>
        </div>
        <p className="flex items-center gap-2 text-sm text-gray-600">
          <Sprout className="size-4 text-green-700" aria-hidden="true" />
          Better Farmers <span className="text-gray-300">|</span> Better Markets <span className="text-gray-300">|</span> A Stronger Tomorrow
        </p>
      </div>

      <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {m.cards.map((c) => (
          <StatCard key={c.label} {...c} value={fmt(c.value)} delta={change(c.value, c.prev)} deltaLabel="vs yesterday" />
        ))}
      </div>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7">
        {m.today.map((c) => (
          <StatCard key={c.label} {...c} value={typeof c.value === 'number' ? fmt(c.value) : c.value} delta={c.prev == null ? null : change(c.raw ?? c.value, c.prev)} deltaLabel="vs yesterday" hint={c.prev == null ? 'right now' : undefined} />
        ))}
      </div>

      <div className="mb-5 grid gap-4 xl:grid-cols-3">
        <Card title="User Logins Trend" subtitle="Today, every two hours">
          <LineChart {...loginTrend} area title="User logins today" />
        </Card>
        <Card title="Registrations Trend" action={<PeriodSelect value={regDays} onChange={setRegDays} label="Registrations" />}>
          <BarChart
            title="New registrations per day"
            labels={regLabels}
            series={[
              { name: 'Farmers', color: SERIES.green, values: perDay(m.farmers, Number(regDays), 'joinedAt') },
              { name: 'Buyers', color: SERIES.blue, values: perDay(m.buyers, Number(regDays), 'joinedAt') },
            ]}
          />
        </Card>
        <Card title="Crop Listings Trend" action={<PeriodSelect value={listDays} onChange={setListDays} label="Listings" />}>
          <BarChart title="New crop listings per day" labels={listLabels} series={[{ name: 'Listings', color: SERIES.green, values: perDay(db.listings, Number(listDays)) }]} />
        </Card>
      </div>

      <div className="mb-5 grid gap-4 lg:grid-cols-2 2xl:grid-cols-4">
        <Card title="Top Crops by Listings" subtitle="Active listings">
          <HBarList title="Top crops by active listings" items={topCrops.map(([id, value]) => ({ label: cropName(id), value, image: cropImage(id) }))} />
        </Card>
        <Card title="Top Districts by Listings" subtitle="Active listings">
          <HBarList title="Top districts by active listings" items={topDistricts.map(([label, value]) => ({ label, value }))} />
        </Card>
        <Card title="Subscription Revenue" action={<PeriodSelect value={revDays} onChange={setRevDays} label="Revenue" />}>
          <p className="text-3xl font-bold text-gray-900">{inrShort(revenue.reduce((a, b) => a + b, 0))}</p>
          <ChangeLine value={change(revenue.reduce((a, b) => a + b, 0), revenuePrev)} label={`vs previous ${revDays} days`} />
          <BarChart title="Subscription revenue per day" labels={revLabels} height={170} format={inr} yFormat={(v) => inrShort(v)} series={[{ name: 'Revenue', color: SERIES.blue, values: revenue }]} />
        </Card>
        <Card title="Plan Purchases" subtitle="Last 30 days">
          <Donut
            title="Plan purchases in the last 30 days"
            center={{ label: 'Purchases' }}
            items={db.plans
              .filter((p) => p.price > 0)
              .map((p, i) => ({ label: p.name.replace(' Plan', ''), value: purchases.get(p.id) ?? 0, color: ORDER[i] }))
              .filter((i) => i.value > 0)}
          />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-4">
        <Card title="Supply vs Demand" subtitle="Top crops: active listings vs open requirements">
          <BarChart
            title="Supply versus demand for top crops"
            labels={supplyCrops.map(cropName)}
            series={[
              { name: 'Supply (Listings)', color: SERIES.green, values: supplyCrops.map((id) => activeListings.filter((l) => l.crop === id).length) },
              { name: 'Demand (Requirements)', color: SERIES.blue, values: supplyCrops.map((id) => openReqs.filter((q) => q.crop === id).length) },
            ]}
          />
        </Card>
        <Card title="Connection Funnel" subtitle="From buyer requirement to connection">
          <Funnel
            stages={[
              { label: 'Buyer Requirements', value: db.requirements.length },
              { label: 'Matched with Farmers', value: db.requirements.filter((q) => q.responses.length > 0).length },
              { label: 'Contact Initiated', value: reqConnections.length },
              { label: 'Successful Connections', value: reqConnections.filter((c) => c.status === 'connected' || c.status === 'closed').length },
            ]}
          />
        </Card>
        <Card title="Pending Actions" bodyClass="p-2">
          <ul>
            {pendingActions(db).map((item) => (
              <li key={item.label}>
                <Link to={item.to} className="flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm hover:bg-gray-50">
                  <span className="text-gray-700">{item.label}</span>
                  <span className="flex items-center gap-1 font-bold text-red-600 tabular-nums">
                    {fmt(item.count)}
                    <ChevronRight className="size-4 text-gray-400" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <Card
          title="Recent Activity"
          action={
            <Link to="/admin/analytics/performance" className="text-sm font-semibold text-green-700 hover:underline">
              View All
            </Link>
          }
        >
          <Timeline events={recentActivity(db, 5)} />
        </Card>
      </div>
    </div>
  )
}
