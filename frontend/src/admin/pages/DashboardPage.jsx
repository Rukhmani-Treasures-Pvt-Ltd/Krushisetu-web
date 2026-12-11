import { useState } from 'react'
import { Ban, ClipboardList, Coins, Handshake, IndianRupee, Leaf, Sprout, Store, Tractor, UserPlus } from 'lucide-react'
import { Link } from 'react-router'
import { SERIES } from '../lib/chartColors.js'
import { change, fmt, inr, shortDate } from '../lib/format.js'
import { activityEvents, categoryLabel, listingStatusLabels } from '../lib/live.js'
import { useServer } from '../lib/server.js'
import { useAdmin } from '../lib/session.js'
import { Card } from '../ui/basics.jsx'
import { BarChart, Donut, HBarList } from '../ui/charts.jsx'
import { Select } from '../ui/Form.jsx'
import { LoadError, Loading, Notice } from '../ui/Live.jsx'
import { StatCard } from '../ui/StatCard.jsx'
import { Timeline } from '../ui/Timeline.jsx'

const periodOptions = [
  ['7', 'Last 7 Days'],
  ['30', 'Last 30 Days'],
]

function PeriodSelect({ value, onChange, label }) {
  return <Select aria-label={`${label} period`} className="w-36" options={periodOptions} value={value} onChange={(e) => onChange(e.target.value)} />
}

// Listing statuses in the donut, in a fixed order and colour (status colours stay with their status).
const statusSlices = [
  ['active', SERIES.green],
  ['inactive', SERIES.violet],
  ['sold', SERIES.blue],
  ['rejected', SERIES.red],
]

export default function DashboardPage() {
  const admin = useAdmin()
  const { data: stats, status, error, reload } = useServer('/admin/stats/')
  const { data: activity } = useServer('/admin/activity/?pageSize=6')
  const [regDays, setRegDays] = useState('7')
  const [listDays, setListDays] = useState('7')
  const [unlockDays, setUnlockDays] = useState('7')

  const header = (
    <div className="mb-5">
      <h1 className="font-heading text-2xl font-bold tracking-tight text-gray-900">Welcome back, {admin.name?.split(' ')[0] || 'Admin'}!</h1>
      <p className="text-sm text-gray-500">Here’s what’s happening on KrushiSetu.</p>
    </div>
  )
  if (!stats) {
    return (
      <div>
        {header}
        <Card>{status === 'error' ? <LoadError error={error} onRetry={reload} /> : <Loading label="Loading dashboard…" />}</Card>
      </div>
    )
  }

  const days = stats.days
  const [today, yesterday] = [days.at(-1), days.at(-2)]
  const last = (n) => days.slice(-Number(n))
  const labels = (n) => last(n).map((d) => shortDate(`${d.date}T00:00:00`))
  const values = (n, key) => last(n).map((d) => d[key])

  const totals = [
    { label: 'Farmers', value: fmt(stats.farmers), icon: Tractor, to: '/admin/farmers' },
    { label: 'Buyers', value: fmt(stats.buyers), icon: Store, tone: 'blue', to: '/admin/buyers' },
    { label: 'Live Listings', value: fmt(stats.listings.active), icon: Sprout, tone: 'teal', to: '/admin/listings?tab=active' },
    { label: 'Connections', value: fmt(stats.unlocks), icon: Handshake, tone: 'violet', to: '/admin/connections', hint: 'numbers unlocked' },
    {
      label: 'Open Requirements', value: fmt(stats.requirements?.open ?? 0), icon: ClipboardList, tone: 'amber', to: '/admin/requirements?tab=open',
      hint: `${fmt(stats.requirements?.total ?? 0)} posted in all`,
    },
    {
      label: 'Money Received', value: inr(stats.packs.revenue), icon: IndianRupee, tone: 'orange', to: '/admin/transactions',
      hint: stats.testMode ? `test mode · ${fmt(stats.packs.creditsSold)} credits given` : `${fmt(stats.packs.creditsSold)} credits sold`,
    },
  ]
  const todayCards = [
    { label: 'New Farmers Today', key: 'farmers', icon: UserPlus, to: '/admin/farmers?range=today&filters=1' },
    { label: 'New Buyers Today', key: 'buyers', icon: UserPlus, tone: 'blue', to: '/admin/buyers?range=today&filters=1' },
    { label: 'New Listings Today', key: 'listings', icon: Leaf, tone: 'teal', to: '/admin/listings?range=today&filters=1' },
    { label: 'Connections Today', key: 'unlocks', icon: Handshake, tone: 'violet', to: '/admin/connections?range=today&filters=1' },
    { label: 'Requirements Today', key: 'requirements', icon: ClipboardList, tone: 'amber', to: '/admin/requirements?range=today&filters=1' },
  ]

  return (
    <div>
      {header}
      {stats.testMode && (
        <Notice>
          <strong>Payments are in test mode.</strong> Contact packs and boosts are free, so “Money Received” stays ₹0.
        </Notice>
      )}

      <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {totals.map((card) => (
          <StatCard key={card.label} {...card} />
        ))}
      </div>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {todayCards.map(({ key, ...card }) => (
          <StatCard key={key} {...card} value={fmt(today[key])} delta={change(today[key], yesterday[key])} deltaLabel="vs yesterday" />
        ))}
      </div>

      <div className="mb-5 grid gap-4 xl:grid-cols-3">
        <Card title="New Registrations" action={<PeriodSelect value={regDays} onChange={setRegDays} label="Registrations" />}>
          <BarChart
            title="New farmers and buyers per day"
            labels={labels(regDays)}
            series={[
              { name: 'Farmers', color: SERIES.green, values: values(regDays, 'farmers') },
              { name: 'Buyers', color: SERIES.blue, values: values(regDays, 'buyers') },
            ]}
          />
        </Card>
        <Card title="New Listings" action={<PeriodSelect value={listDays} onChange={setListDays} label="Listings" />}>
          <BarChart title="New crop listings per day" labels={labels(listDays)} series={[{ name: 'Listings', color: SERIES.green, values: values(listDays, 'listings') }]} />
        </Card>
        <Card title="Connections" action={<PeriodSelect value={unlockDays} onChange={setUnlockDays} label="Connections" />}>
          <BarChart title="Farmer numbers unlocked per day" labels={labels(unlockDays)} series={[{ name: 'Connections', color: SERIES.violet, values: values(unlockDays, 'unlocks') }]} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-4">
        <Card title="Top Crops" subtitle="Live listings">
          <HBarList title="Top crops by live listings" items={stats.topCategories.map((c) => ({ label: categoryLabel(c.id), value: c.count }))} />
        </Card>
        <Card title="Top Districts" subtitle="Live listings">
          <HBarList title="Top districts by live listings" items={stats.topDistricts.map((d) => ({ label: d.id, value: d.count }))} />
        </Card>
        <Card title="Listings by Status" subtitle="Not counting ones farmers deleted">
          <Donut
            title="Listings by status"
            center={{ label: 'Listings' }}
            items={statusSlices.map(([key, color]) => ({ label: listingStatusLabels[key], value: stats.listings[key], color })).filter((i) => i.value > 0)}
          />
        </Card>
        <Card
          title="Needs Attention"
          bodyClass="p-2"
        >
          <ul>
            {[
              { label: 'Rejected listings', count: stats.listings.rejected, to: '/admin/listings?tab=rejected', icon: Leaf },
              { label: 'Hidden listings', count: stats.listings.inactive, to: '/admin/listings?tab=inactive', icon: Leaf },
              { label: 'Blocked users', count: stats.blocked, to: '/admin/users?status=blocked', icon: Ban },
              { label: 'Credits used', count: stats.creditsUsed, to: '/admin/transactions?tab=unlock', icon: Coins },
            ].map((item) => (
              <li key={item.label}>
                <Link to={item.to} className="flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm hover:bg-gray-50">
                  <span className="flex items-center gap-2 text-gray-700">
                    <item.icon className="size-4 text-gray-400" aria-hidden="true" />
                    {item.label}
                  </span>
                  <span className="font-bold text-gray-900 tabular-nums">{fmt(item.count)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="border-t border-gray-100 px-3 pt-3 pb-2">
            <p className="mb-2 text-sm font-bold text-gray-900">Recent Staff Activity</p>
            <Timeline events={activityEvents(activity?.results ?? [])} empty="No staff actions yet." />
          </div>
        </Card>
      </div>
    </div>
  )
}
