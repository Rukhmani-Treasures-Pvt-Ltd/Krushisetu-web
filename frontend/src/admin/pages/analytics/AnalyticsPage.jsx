import {
  Activity, Ban, Clock, Coins, Crown, Eye, Handshake, IndianRupee, Leaf, Lightbulb, MessageSquareReply, Percent, Repeat, Rocket, Search, SearchX,
  ShoppingBasket, Sprout, Store, Tractor, TrendingUp, Users, WalletCards,
} from 'lucide-react'
import { Link } from 'react-router'
import { analyticsPath, ANALYTICS_DAYS, boostPlanLabel, bucketLabels, delta, packLabel, partlyTracked } from '../../lib/analytics.js'
import { ORDER, SERIES } from '../../lib/chartColors.js'
import { date, fmt, inr, inrShort, percent } from '../../lib/format.js'
import { useServer } from '../../lib/server.js'
import { useParam } from '../../lib/useParam.js'
import { Card, PageHeader } from '../../ui/basics.jsx'
import { BarChart, Donut, Funnel, HBarList, LineChart } from '../../ui/charts.jsx'
import { DataTable } from '../../ui/DataTable.jsx'
import { Select } from '../../ui/Form.jsx'
import { LoadError, Loading, Notice } from '../../ui/Live.jsx'
import { StatCard } from '../../ui/StatCard.jsx'
import { Timeline } from '../../ui/Timeline.jsx'

// Analytics screens. Every number comes from the server (backend/analytics/stats.py) for the last
// 7, 30 or 90 days, compared with the same number of days before.

const titles = {
  overview: ['Analytics Overview', 'Key platform numbers and how they changed.'],
  users: ['User Analytics', 'Farmer and buyer growth, activity and where they are.'],
  crops: ['Crop Listing Analytics', 'Listings, views, demand and prices by crop.'],
  requirements: ['Buyer Requirement Analytics', 'What buyers ask for and how farmers respond.'],
  connections: ['Connection Analytics', 'Farmer numbers unlocked by buyers.'],
  revenue: ['Revenue Analytics', 'Money from contact packs and boosts, less refunds.'],
  plans: ['Packs & Boosts', 'Contact credits sold and used, and listing boosts.'],
  performance: ['Platform Performance', 'Searches, activity, support and content.'],
}

function Insights({ items }) {
  const list = items.filter(Boolean)
  return (
    <Card title="Key Insights">
      {list.length ? (
        <ul className="space-y-3">
          {list.map((text) => (
            <li key={text} className="flex gap-2 text-sm text-gray-700">
              <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
              {text}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-gray-500">Not enough activity yet.</p>
      )}
    </Card>
  )
}

const Grid = ({ children, cols = 'lg:grid-cols-2' }) => <div className={`mb-4 grid gap-4 ${cols}`}>{children}</div>
const Stats = ({ children }) => <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
const Figures = ({ items }) => (
  <dl className="grid grid-cols-2 gap-4">
    {items.map(([label, value, hint]) => (
      <div key={label}>
        <dt className="text-xs text-gray-500">{label}</dt>
        <dd className="mt-0.5 text-xl font-bold text-gray-900">{value}</dd>
        {hint && <dd className="text-xs text-gray-500">{hint}</dd>}
      </div>
    ))}
  </dl>
)

// "up 12.5%" / "down 3.0%" / "" (nothing to compare with).
function trendWord(pair) {
  const value = delta(pair)
  if (value === null || value === 0) return ''
  return ` (${value > 0 ? 'up' : 'down'} ${Math.abs(value).toFixed(1)}%)`
}

const ranked = (items) => items.map((i) => ({ label: i.label, value: i.count }))
const coloured = (items) => items.map((i, n) => ({ label: i.label, value: i.count, color: ORDER[n % ORDER.length] }))

function TrackingNote({ data }) {
  if (!partlyTracked(data)) return null
  return (
    <Notice tone="blue">
      Searches, listing views and active users are counted from {data.trackingSince ? <strong>{date(data.trackingSince)}</strong> : 'today'}, when
      analytics started. Days before that show 0 for these numbers.
    </Notice>
  )
}

function TestModeNote({ data, testValue }) {
  if (!data.testMode) return null
  return (
    <Notice tone="amber">
      <strong>Payments run on the test checkout.</strong> No money is taken, so revenue stays at ₹0.
      {testValue && ' “Test value” shows what the test payments would have cost.'}
    </Notice>
  )
}

function Overview({ data, labels, deltaLabel, days }) {
  const top = data.topCategory
  return (
    <>
      <TrackingNote data={data} />
      <Stats>
        <StatCard label="Total Users" value={fmt(data.users.total)} icon={Users} delta={delta(data.users)} deltaLabel={`new users ${deltaLabel}`} to="/admin/users" />
        <StatCard label="Live Listings" value={fmt(data.activeListings)} icon={Sprout} tone="teal" delta={delta(data.listings)} deltaLabel={`new listings ${deltaLabel}`} to="/admin/listings" />
        <StatCard label="Numbers Unlocked" value={fmt(data.unlocks.current)} icon={Handshake} tone="blue" delta={delta(data.unlocks)} deltaLabel={deltaLabel} to="/admin/connections" />
        <StatCard label="Buyer Requirements" value={fmt(data.requirements.current)} icon={ShoppingBasket} tone="amber" delta={delta(data.requirements)} deltaLabel={deltaLabel} to="/admin/requirements" />
      </Stats>
      <Grid cols="lg:grid-cols-[2fr_1fr]">
        <Card title="Platform Growth" subtitle="Registered farmers and buyers">
          <LineChart
            title="Platform growth"
            labels={labels}
            series={[
              { name: 'Farmers', color: SERIES.green, values: data.growth.farmers },
              { name: 'Buyers', color: SERIES.blue, values: data.growth.buyers },
            ]}
          />
        </Card>
        <Insights
          items={[
            `${fmt(data.users.current)} new users joined in the last ${days} days${trendWord(data.users)}.`,
            `${fmt(data.activeUsers.current)} farmers and buyers used the app in the last ${days} days.`,
            `Buyers unlocked ${fmt(data.unlocks.current)} farmer numbers${trendWord(data.unlocks)}.`,
            top && `Most listed category: ${top.label} (${percent(top.share, 1, 0)} of listings).`,
          ]}
        />
      </Grid>
      <Grid cols="lg:grid-cols-3">
        <Card title="New Listings vs Requirements">
          <BarChart
            title="New listings and requirements"
            labels={labels}
            series={[
              { name: 'Listings', color: SERIES.green, values: data.trend.listings },
              { name: 'Requirements', color: SERIES.blue, values: data.trend.requirements },
            ]}
          />
        </Card>
        <Card title="Numbers Unlocked">
          <LineChart title="Numbers unlocked" area labels={labels} series={[{ name: 'Unlocked', color: SERIES.blue, values: data.trend.unlocks }]} />
        </Card>
        <Card title="Users by Type">
          <Donut
            title="Users by type"
            items={[
              { label: 'Farmers', value: data.farmers, color: SERIES.green },
              { label: 'Buyers', value: data.buyers, color: SERIES.blue },
            ]}
          />
        </Card>
      </Grid>
    </>
  )
}

function UsersScreen({ data, labels, deltaLabel }) {
  return (
    <>
      <TrackingNote data={data} />
      <Stats>
        <StatCard label="Total Users" value={fmt(data.total)} icon={Users} hint={`${fmt(data.farmers)} farmers · ${fmt(data.buyers)} buyers`} to="/admin/users" />
        <StatCard label="New Users" value={fmt(data.new.current)} icon={TrendingUp} tone="teal" delta={delta(data.new)} deltaLabel={deltaLabel} />
        <StatCard label="Active Users" value={fmt(data.active.current)} icon={Activity} tone="blue" delta={delta(data.active)} deltaLabel={deltaLabel} hint="Used the app at least once" />
        <StatCard label="Blocked" value={fmt(data.blocked)} icon={Ban} tone="red" to="/admin/users?status=blocked" />
      </Stats>
      <Grid cols="lg:grid-cols-[2fr_1fr]">
        <Card title="New Registrations" subtitle="Farmers and buyers who joined">
          <BarChart
            title="New registrations"
            labels={labels}
            series={[
              { name: 'Farmers', color: SERIES.green, values: data.registrations.farmers },
              { name: 'Buyers', color: SERIES.blue, values: data.registrations.buyers },
            ]}
          />
        </Card>
        <Card title="Users by Type">
          <Donut
            title="Users by type"
            items={[
              { label: 'Farmers', value: data.farmers, color: SERIES.green },
              { label: 'Buyers', value: data.buyers, color: SERIES.blue },
            ]}
          />
        </Card>
      </Grid>
      <Grid cols="lg:grid-cols-3">
        <Card title="Daily Active Users" subtitle="Average per day">
          <LineChart
            title="Daily active users"
            labels={labels}
            format={(v) => v.toFixed(1)}
            series={[
              { name: 'Farmers', color: SERIES.green, values: data.dailyActive.farmers },
              { name: 'Buyers', color: SERIES.blue, values: data.dailyActive.buyers },
            ]}
          />
        </Card>
        <Card title="Users by District">
          <HBarList title="Users by district" items={ranked(data.byDistrict)} />
        </Card>
        <Card title="App Language">
          <Donut title="Users by app language" items={coloured(data.byLanguage)} />
        </Card>
      </Grid>
      {data.byState.length > 1 && (
        <Card title="Users by State">
          <HBarList title="Users by state" items={ranked(data.byState)} />
        </Card>
      )}
    </>
  )
}

function Crops({ data, labels, deltaLabel }) {
  const top = data.byCategory[0]
  return (
    <>
      <TrackingNote data={data} />
      <Stats>
        <StatCard label="Total Listings" value={fmt(data.total)} icon={Leaf} delta={delta(data.new)} deltaLabel={`new ${deltaLabel}`} to="/admin/listings" />
        <StatCard label="Live Listings" value={fmt(data.active)} icon={Sprout} tone="teal" />
        <StatCard label="Listing Views" value={fmt(data.viewsInPeriod.current)} icon={Eye} tone="blue" delta={delta(data.viewsInPeriod)} deltaLabel={deltaLabel} hint={`${fmt(data.views)} views of all time`} />
        <StatCard label="Top Category" value={top?.label ?? '—'} icon={Crown} tone="amber" hint={top ? `${fmt(top.listings)} listings` : undefined} />
      </Stats>
      <Grid>
        <Card title="New Listings">
          <LineChart title="New listings" area labels={labels} series={[{ name: 'Listings', color: SERIES.green, values: data.trend.listings }]} />
        </Card>
        <Card title="Listing Views">
          <LineChart title="Listing views" area labels={labels} series={[{ name: 'Views', color: SERIES.blue, values: data.trend.views }]} />
        </Card>
      </Grid>
      <Grid cols="lg:grid-cols-[2fr_1fr]">
        <Card title="Performance by Category" subtitle="All listings" bodyClass="pt-3">
          <DataTable
            noun="categories"
            caption="Performance by category"
            rows={data.byCategory}
            pageSizes={[8, 16]}
            empty={<p className="py-8 text-center text-sm text-gray-500">No listings yet.</p>}
            columns={[
              { key: 'label', label: 'Category', render: (r) => <span className="font-medium text-gray-900">{r.label}</span>, sort: (r) => r.label },
              { key: 'listings', label: 'Listings', render: (r) => fmt(r.listings), sort: (r) => r.listings, align: 'right' },
              { key: 'active', label: 'Live', render: (r) => fmt(r.active), sort: (r) => r.active, align: 'right' },
              { key: 'views', label: 'Views', render: (r) => fmt(r.views), sort: (r) => r.views, align: 'right' },
              { key: 'saves', label: 'Saved', render: (r) => fmt(r.saves), sort: (r) => r.saves, align: 'right' },
              { key: 'unlocks', label: 'Unlocked', render: (r) => fmt(r.unlocks), sort: (r) => r.unlocks, align: 'right' },
              { key: 'avgPrice', label: 'Avg ₹/quintal', render: (r) => (r.avgPrice ? inr(r.avgPrice) : '—'), sort: (r) => r.avgPrice ?? 0, align: 'right' },
            ]}
          />
        </Card>
        <Card title="Listings by Status">
          <Donut title="Listings by status" items={coloured(data.status.filter((s) => s.count))} />
        </Card>
      </Grid>
      <Grid cols="lg:grid-cols-[2fr_1fr]">
        <Card title="Most Listed Crops" subtitle="Live listings" bodyClass="pt-3">
          <DataTable
            noun="crops"
            caption="Most listed crops"
            rows={data.topVarieties.map((r) => ({ ...r, id: `${r.category}-${r.name}` }))}
            pageSizes={[8]}
            empty={<p className="py-8 text-center text-sm text-gray-500">No live listings.</p>}
            columns={[
              { key: 'name', label: 'Crop', render: (r) => <span className="font-medium text-gray-900 capitalize">{r.name}</span> },
              { key: 'category', label: 'Category', render: (r) => r.category },
              { key: 'count', label: 'Listings', render: (r) => fmt(r.count), align: 'right' },
              { key: 'avgPrice', label: 'Avg ₹/quintal', render: (r) => inr(r.avgPrice), align: 'right' },
            ]}
          />
        </Card>
        <Card title="Live Listings by District">
          <HBarList title="Live listings by district" items={ranked(data.byDistrict)} />
        </Card>
      </Grid>
    </>
  )
}

function RequirementsScreen({ data, labels, deltaLabel, days }) {
  return (
    <>
      <Stats>
        <StatCard label="Total Requirements" value={fmt(data.total)} icon={ShoppingBasket} delta={delta(data.new)} deltaLabel={`new ${deltaLabel}`} to="/admin/requirements" />
        <StatCard label="Open Now" value={fmt(data.open)} icon={Clock} tone="amber" to="/admin/requirements?tab=open" />
        <StatCard label="Offers from Farmers" value={fmt(data.offers.current)} icon={Tractor} tone="teal" delta={delta(data.offers)} deltaLabel={deltaLabel} />
        <StatCard label="Got an Offer" value={percent(data.answeredInPeriod, data.createdInPeriod, 0)} icon={Percent} tone="violet" hint={`${fmt(data.answeredInPeriod)} of ${fmt(data.createdInPeriod)} new requirements`} />
      </Stats>
      <Grid cols="lg:grid-cols-[2fr_1fr]">
        <Card title="Requirements and Offers">
          <BarChart
            title="New requirements and offers"
            labels={labels}
            series={[
              { name: 'Requirements', color: SERIES.blue, values: data.trend.requirements },
              { name: 'Offers', color: SERIES.green, values: data.trend.offers },
            ]}
          />
        </Card>
        <Card title="By Status">
          <Donut title="Requirements by status" items={coloured(data.status)} />
        </Card>
      </Grid>
      <Grid cols="lg:grid-cols-3">
        <Card title="Most Asked Categories">
          <HBarList title="Requirements by category" color={SERIES.blue} items={ranked(data.byCategory)} />
        </Card>
        <Card title="Top Districts">
          <HBarList title="Requirements by district" color={SERIES.blue} items={ranked(data.byDistrict)} />
        </Card>
        <Insights
          items={[
            data.byCategory[0] && `${data.byCategory[0].label} is asked for most (${fmt(data.byCategory[0].count)} requirements).`,
            data.byDistrict[0] && `${data.byDistrict[0].label} district has ${percent(data.byDistrict[0].count, data.total)} of all requirements.`,
            `${fmt(data.new.current)} new requirements in the last ${days} days${trendWord(data.new)}.`,
            `Each requirement gets ${data.avgOffers} farmer offers on average.`,
            `${fmt(data.unlocksFromOffers.current)} farmer numbers were unlocked from offers in the last ${days} days.`,
          ]}
        />
      </Grid>
      <Card title="Waiting for an Offer" subtitle="Open requirements no farmer has answered yet, oldest first" bodyClass="pt-1">
        <DataTable
          noun="requirements"
          caption="Open requirements without offers"
          rows={data.waiting}
          pageSizes={[5]}
          empty={<p className="py-8 text-center text-sm text-gray-500">Every open requirement has an offer.</p>}
          columns={[
            { key: 'title', label: 'Requirement', render: (r) => <Link className="font-semibold text-gray-900 hover:text-green-700 hover:underline" to={`/admin/requirements/${r.id}`}>{r.title}</Link> },
            { key: 'buyer', label: 'Buyer', render: (r) => r.buyer },
            { key: 'district', label: 'District', render: (r) => r.district },
            { key: 'createdAt', label: 'Posted', render: (r) => date(r.createdAt) },
            { key: 'neededBy', label: 'Needed By', render: (r) => date(r.neededBy) },
          ]}
        />
      </Card>
    </>
  )
}

function Connections({ data, labels, deltaLabel }) {
  return (
    <>
      <TrackingNote data={data} />
      <Stats>
        <StatCard label="Numbers Unlocked" value={fmt(data.new.current)} icon={Handshake} delta={delta(data.new)} deltaLabel={deltaLabel} hint={`${fmt(data.total)} of all time`} to="/admin/connections" />
        <StatCard label="Buyers Who Unlocked" value={fmt(data.buyers.current)} icon={Store} tone="blue" delta={delta(data.buyers)} deltaLabel={deltaLabel} />
        <StatCard label="Farmers Contacted" value={fmt(data.farmers.current)} icon={Tractor} tone="teal" delta={delta(data.farmers)} deltaLabel={deltaLabel} />
        <StatCard label="Repeat Buyers" value={fmt(data.repeatBuyers)} icon={Repeat} tone="violet" hint="Unlocked 2 or more numbers" />
      </Stats>
      <Grid cols="lg:grid-cols-[2fr_1fr]">
        <Card title="Numbers Unlocked">
          <LineChart title="Numbers unlocked" area labels={labels} series={[{ name: 'Unlocked', color: SERIES.green, values: data.trend }]} />
        </Card>
        <Card title="Where Buyers Unlocked">
          <Donut title="Unlocks by source" items={coloured(data.source)} />
        </Card>
      </Grid>
      <Grid cols="lg:grid-cols-3">
        <Card title="Unlocks by Category">
          <HBarList title="Unlocks by category" items={ranked(data.byCategory)} />
        </Card>
        <Card title="From View to Number" subtitle="Listing views, saves and unlocks">
          <Funnel
            stages={[
              { label: 'Listing views', value: data.funnel.views },
              { label: 'Saved', value: data.funnel.saves },
              { label: 'Number unlocked', value: data.funnel.unlocks },
            ]}
          />
        </Card>
        <Card title="Most Contacted Farmers" bodyClass="pt-1">
          <DataTable
            noun="farmers"
            caption="Most contacted farmers"
            rows={data.topFarmers}
            pageSizes={[5]}
            empty={<p className="py-8 text-center text-sm text-gray-500">No numbers unlocked in this period.</p>}
            columns={[
              {
                key: 'name', label: 'Farmer', render: (r) => (
                  <span className="leading-tight">
                    <Link className="font-semibold text-gray-900 hover:text-green-700 hover:underline" to={`/admin/farmers/${r.id}`}>{r.name}</Link>
                    <span className="block text-xs text-gray-500">{r.district || '—'}</span>
                  </span>
                ),
              },
              { key: 'unlocks', label: 'Unlocks', render: (r) => fmt(r.unlocks), align: 'right' },
              { key: 'buyers', label: 'Buyers', render: (r) => fmt(r.buyers), align: 'right' },
            ]}
          />
        </Card>
      </Grid>
    </>
  )
}

function Revenue({ data, labels, deltaLabel }) {
  // Buyers pay for packs (blue, as buyers are on every chart), farmers for boosts (green).
  const money = [
    { name: 'Packs', color: SERIES.blue, values: data.trend.packs },
    { name: 'Boosts', color: SERIES.green, values: data.trend.boosts },
  ]
  if (data.trend.refunds.some(Boolean)) money.push({ name: 'Refunds', color: SERIES.violet, values: data.trend.refunds })
  if (data.testMode || data.trend.testValue.some(Boolean)) money.push({ name: 'Test value', color: SERIES.yellow, values: data.trend.testValue })
  const allTime = `${inrShort(data.allTime.revenue)} of all time`
  const packColumns = [
    { key: 'id', label: 'Pack', render: (r) => <span className="font-semibold text-gray-900">{packLabel(r.id)}</span> },
    { key: 'price', label: 'Price', render: (r) => `${inr(r.price)} · ${fmt(r.contacts)} contact${r.contacts === 1 ? '' : 's'}` },
    { key: 'sold', label: 'Bought', render: (r) => fmt(r.sold), sort: (r) => r.sold, align: 'right' },
    { key: 'credits', label: 'Credits', render: (r) => fmt(r.credits), sort: (r) => r.credits, align: 'right' },
    { key: 'revenue', label: 'Revenue', render: (r) => inr(r.revenue), sort: (r) => r.revenue, align: 'right' },
    { key: 'testValue', label: 'Test value', render: (r) => inr(r.testValue), sort: (r) => r.testValue, align: 'right' },
  ]
  return (
    <>
      <TestModeNote data={data} testValue />
      <Stats>
        <StatCard
          label="Net Revenue"
          value={inrShort(data.revenue.current)}
          icon={IndianRupee}
          delta={delta(data.revenue)}
          deltaLabel={deltaLabel}
          hint={data.refunded.current ? `${inrShort(data.refunded.current)} refunded · ${allTime}` : allTime}
          to="/admin/payments"
        />
        <StatCard label="From Boosts" value={inrShort(data.boostRevenue)} icon={Rocket} tone="teal" hint={`${inrShort(data.packRevenue)} from packs`} to="/admin/payments" />
        <StatCard
          label="Packs Bought"
          value={fmt(data.purchases.current)}
          icon={WalletCards}
          tone="blue"
          delta={delta(data.purchases)}
          deltaLabel={deltaLabel}
          hint={`${fmt(data.payingBuyers.current)} paying buyer${data.payingBuyers.current === 1 ? '' : 's'}`}
          to="/admin/transactions?tab=pack"
        />
        <StatCard
          label={data.testMode ? 'Test Value' : 'Credits Sold'}
          value={data.testMode ? inrShort(data.testValue.current) : fmt(data.creditsSold.current)}
          icon={data.testMode ? Coins : Handshake}
          tone="amber"
          hint={data.testMode ? `packs and boosts · ${fmt(data.creditsSold.current)} credits sold` : 'Contacts buyers can unlock'}
        />
      </Stats>
      <Grid cols="lg:grid-cols-[2fr_1fr]">
        <Card title="Revenue Trend">
          <LineChart title="Revenue" area labels={labels} format={inr} yFormat={inrShort} series={money} />
        </Card>
        <Card title="Packs Bought">
          <BarChart title="Packs bought" labels={labels} series={[{ name: 'Packs', color: SERIES.green, values: data.trend.purchases }]} />
        </Card>
      </Grid>
      <Grid cols="lg:grid-cols-[2fr_1fr]">
        <Card title="By Pack" subtitle="This period" bodyClass="pt-1">
          <DataTable noun="packs" caption="Packs bought in this period" rows={data.byPack} pageSizes={[5]} columns={packColumns} />
        </Card>
        <Card title="Packs Bought" subtitle="All time">
          <Donut title="Packs bought, all time" items={data.byPackAllTime.filter((p) => p.sold).map((p, i) => ({ label: packLabel(p.id), value: p.sold, color: ORDER[i] }))} />
        </Card>
      </Grid>
    </>
  )
}

function Plans({ data, labels, deltaLabel }) {
  const perf = data.performance
  return (
    <>
      <TestModeNote data={data} />
      <Stats>
        <StatCard label="Credits Sold" value={fmt(data.credits.sold)} icon={WalletCards} hint={`Staff added ${fmt(data.credits.staff)}`} />
        <StatCard label="Credits Used" value={fmt(data.credits.used)} icon={Handshake} tone="blue" hint="One per number unlocked" />
        <StatCard label="Unused Credits" value={fmt(data.credits.unused)} icon={Coins} tone="amber" hint="Held by buyers right now" />
        <StatCard label="Boosts Started" value={fmt(data.boosts.current)} icon={Rocket} tone="violet" delta={delta(data.boosts)} deltaLabel={deltaLabel} hint={`${fmt(data.boostHours)} hours · ${fmt(data.boostingNow)} running now`} />
      </Stats>
      <Grid>
        <Card title="Credits Sold vs Used">
          <BarChart
            title="Credits sold and used"
            labels={labels}
            series={[
              { name: 'Sold', color: SERIES.green, values: data.creditTrend.sold },
              { name: 'Used', color: SERIES.blue, values: data.creditTrend.used },
            ]}
          />
        </Card>
        <Card title="Boosts Started">
          <LineChart title="Boosts started" area labels={labels} series={[{ name: 'Boosts', color: SERIES.violet, values: data.boostTrend }]} />
        </Card>
      </Grid>
      <Grid cols="lg:grid-cols-3">
        <Card title="Boosts by Plan">
          <Donut title="Boosts by plan" items={data.byPlan.filter((p) => p.count).map((p, i) => ({ label: `${boostPlanLabel(p.id)} (${p.hours} h)`, value: p.count, color: ORDER[i] }))} />
        </Card>
        <Card title="Boost Results" subtitle="Boosts started in this period">
          <Figures
            items={[
              ['Shown as sponsored', fmt(perf.shown)],
              ['Opened from sponsored', fmt(perf.opened)],
              ['Click rate', perf.clickRate === null ? '—' : percent(perf.clickRate, 1)],
              ['Views while boosted', fmt(perf.views)],
            ]}
          />
        </Card>
        <Card title="Contact Packs" subtitle="This period" bodyClass="pt-1">
          <DataTable
            noun="packs"
            caption="Contact packs bought in this period"
            rows={data.packs}
            pageSizes={[5]}
            columns={[
              { key: 'id', label: 'Pack', render: (r) => <span className="font-semibold text-gray-900">{packLabel(r.id)}</span> },
              { key: 'sold', label: 'Bought', render: (r) => fmt(r.sold), align: 'right' },
              { key: 'credits', label: 'Credits', render: (r) => fmt(r.credits), align: 'right' },
            ]}
          />
        </Card>
      </Grid>
      <Card title="Best Boosts" subtitle="Most views while boosted, this period" bodyClass="pt-1">
        <DataTable
          noun="boosts"
          caption="Best boosts"
          rows={data.topBoosts}
          pageSizes={[5]}
          empty={<p className="py-8 text-center text-sm text-gray-500">No boosts started in this period.</p>}
          columns={[
            { key: 'title', label: 'Listing', render: (r) => <Link className="font-semibold text-gray-900 hover:text-green-700 hover:underline" to={`/admin/listings/${r.listingId}`}>{r.title}</Link> },
            { key: 'farmer', label: 'Farmer', render: (r) => r.farmer },
            { key: 'plan', label: 'Plan', render: (r) => boostPlanLabel(r.plan) },
            { key: 'shown', label: 'Shown', render: (r) => fmt(r.shown), align: 'right' },
            { key: 'opened', label: 'Opened', render: (r) => fmt(r.opened), align: 'right' },
            { key: 'views', label: 'Views', render: (r) => fmt(r.views), align: 'right' },
            { key: 'running', label: 'Status', render: (r) => (r.running ? 'Running' : 'Ended') },
          ]}
        />
      </Card>
    </>
  )
}

function Performance({ data, labels, deltaLabel }) {
  const support = data.support
  const votes = data.content.faqYes + data.content.faqNo
  return (
    <>
      <TrackingNote data={data} />
      <Stats>
        <StatCard label="Searches" value={fmt(data.searches.current)} icon={Search} delta={delta(data.searches)} deltaLabel={deltaLabel} />
        <StatCard
          label="Found Nothing"
          value={fmt(data.emptySearches.current)}
          icon={SearchX}
          tone="red"
          upIsBad
          delta={delta(data.emptySearches)}
          deltaLabel={deltaLabel}
          hint={`${percent(data.emptySearches.current, data.searches.current, 0)} of searches`}
          to="/admin/search-gaps"
        />
        <StatCard label="Listing Views" value={fmt(data.listingViews.current)} icon={Eye} tone="blue" delta={delta(data.listingViews)} deltaLabel={deltaLabel} />
        <StatCard label="Active Users" value={fmt(data.activeUsers.current)} icon={Activity} tone="teal" delta={delta(data.activeUsers)} deltaLabel={deltaLabel} />
      </Stats>
      <Grid>
        <Card title="Searches">
          <BarChart
            title="Searches and searches that found nothing"
            labels={labels}
            series={[
              { name: 'Searches', color: SERIES.green, values: data.trend.searches },
              { name: 'Found nothing', color: SERIES.red, values: data.trend.emptySearches },
            ]}
          />
        </Card>
        <Card title="Daily Active Users" subtitle="Average per day">
          <LineChart title="Daily active users" area labels={labels} format={(v) => v.toFixed(1)} series={[{ name: 'Active users', color: SERIES.blue, values: data.trend.activeUsers }]} />
        </Card>
      </Grid>
      <Grid cols="lg:grid-cols-3">
        <Card title="Searched, Not Listed" subtitle="Most searched crops nobody sells" action={<Link to="/admin/search-gaps" className="text-sm font-semibold text-green-700 hover:underline">View all</Link>}>
          <HBarList title="Searches with no listing" color={SERIES.red} items={data.topGaps.map((g) => ({ label: g.text, value: g.searches }))} />
        </Card>
        <Card title="Help & Support" subtitle="This period" action={<Link to="/admin/support" className="text-sm font-semibold text-green-700 hover:underline">Open</Link>}>
          <Figures
            items={[
              ['Questions asked', fmt(support.opened.current)],
              ['Resolved', fmt(support.resolved.current)],
              ['Waiting for staff', fmt(support.waiting), 'Right now'],
              ['First reply', support.firstReplyHours === null ? '—' : `${support.firstReplyHours} h`, 'Median wait'],
            ]}
          />
        </Card>
        <Card title="Blog & FAQs" subtitle="All time" action={<Link to="/admin/content" className="text-sm font-semibold text-green-700 hover:underline">Open</Link>}>
          <Figures
            items={[
              ['Article views', fmt(data.content.articleViews)],
              ['FAQ helpful', votes ? percent(data.content.faqYes, votes, 0) : '—', `${fmt(votes)} votes`],
            ]}
          />
          <p className="mt-4 flex items-center gap-1.5 text-xs text-gray-500">
            <MessageSquareReply className="size-3.5" aria-hidden="true" />
            “Was this helpful?” answers on FAQs
          </p>
        </Card>
      </Grid>
      <Card title="Recent Activity" subtitle="Newest events on the platform">
        <Timeline events={data.recent} />
      </Card>
    </>
  )
}

const screens = { overview: Overview, users: UsersScreen, crops: Crops, requirements: RequirementsScreen, connections: Connections, revenue: Revenue, plans: Plans, performance: Performance }

// Pass `section` for one of the analytics screens.
export default function AnalyticsPage({ section = 'overview' }) {
  const [rangeParam, setRange] = useParam('days', '30')
  const days = ['7', '30', '90'].includes(rangeParam) ? Number(rangeParam) : 30
  const { data, status, error, reload } = useServer(analyticsPath(section, days))
  const [title, subtitle] = titles[section]
  const Screen = screens[section]

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={subtitle}
        crumbs={[['Dashboard', '/admin'], ['Analytics', section === 'overview' ? undefined : '/admin/analytics'], section !== 'overview' && [title]].filter(Boolean)}
        actions={<Select aria-label="Period" className="w-40" options={ANALYTICS_DAYS} value={String(days)} onChange={(e) => setRange(e.target.value === '30' ? '' : e.target.value)} />}
      />
      {data ? (
        <Screen data={data} days={days} labels={bucketLabels(data.window)} deltaLabel={`vs previous ${days} days`} />
      ) : (
        <Card>{status === 'error' ? <LoadError error={error} onRetry={reload} /> : <Loading label="Loading analytics…" />}</Card>
      )}
    </div>
  )
}
