import { CalendarDays, Handshake, Store, Tractor } from 'lucide-react'
import { inRange } from '../../lib/derive.js'
import { dateTime, fmt } from '../../lib/format.js'
import { categoryLabel, categoryOptions } from '../../lib/live.js'
import { useRows } from '../../lib/server.js'
import { ListingCell, MoreNote, UserCell } from '../../ui/Live.jsx'
import { tableEmpty } from '../../ui/tableEmpty.jsx'
import { ListPage } from '../../ui/ListPage.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'

const crop = (u) => `${u.variety} (${categoryLabel(u.category)})`

// Every time a buyer unlocked a farmer's number (one per buyer and farmer).
export default function ConnectionsList() {
  const result = useRows('/admin/unlocks/')
  const { rows } = result
  const distinct = (key) => new Set(rows.map((u) => u[key]?.id ?? u[key]?.name)).size

  return (
    <ListPage
      title="Connections"
      subtitle="Each row is a buyer who unlocked a farmer's phone number."
      crumbs={[['Dashboard', '/admin'], ['Connections']]}
      noun="connections"
      exportName="connections"
      rows={rows}
      dateField="createdAt"
      initialSort={{ key: 'createdAt', dir: 'desc' }}
      empty={tableEmpty(result, 'connections')}
      before={<MoreNote more={result.more} />}
      stats={
        <StatGrid>
          <StatCard label="Total Connections" value={fmt(rows.length)} icon={Handshake} tone="violet" />
          <StatCard label="Last 7 Days" value={fmt(rows.filter((u) => inRange(u.createdAt, '7d')).length)} icon={CalendarDays} tone="teal" to="?range=7d&filters=1" />
          <StatCard label="Buyers Connecting" value={fmt(distinct('buyer'))} icon={Store} tone="blue" />
          <StatCard label="Farmers Contacted" value={fmt(distinct('farmer'))} icon={Tractor} />
        </StatGrid>
      }
      searchPlaceholder="Search buyer, farmer, mobile number, crop…"
      searchText={(u) => `${u.buyer?.name} ${u.buyer?.phone} ${u.farmer?.name} ${u.farmer?.phone} ${crop(u)} ${u.listing?.title ?? ''}`}
      filters={[{ key: 'category', label: 'Crop', options: categoryOptions, quick: true }]}
      exportColumns={[
        { label: 'Date', value: (u) => dateTime(u.createdAt) },
        { label: 'Buyer', value: (u) => u.buyer?.name },
        { label: 'Buyer mobile', value: (u) => u.buyer?.phone },
        { label: 'Farmer', value: (u) => u.farmer?.name },
        { label: 'Farmer mobile', value: (u) => u.farmer?.phone },
        { label: 'Crop', value: crop },
        { label: 'Listing', value: (u) => (u.listing ? `#${u.listing.id}` : '') },
      ]}
      columns={[
        { key: 'buyer', label: 'Buyer', render: (u) => <UserCell user={u.buyer} />, sort: (u) => u.buyer?.name ?? '' },
        { key: 'farmer', label: 'Farmer', render: (u) => <UserCell user={u.farmer} />, sort: (u) => u.farmer?.name ?? '' },
        {
          key: 'crop', label: 'From Listing', sort: crop,
          render: (u) => (u.listing ? <ListingCell listing={{ ...u.listing, category: u.category }} /> : <span className="text-gray-500">{crop(u)} (removed)</span>),
        },
        { key: 'createdAt', label: 'Unlocked On', render: (u) => dateTime(u.createdAt), sort: (u) => u.createdAt },
      ]}
    />
  )
}
