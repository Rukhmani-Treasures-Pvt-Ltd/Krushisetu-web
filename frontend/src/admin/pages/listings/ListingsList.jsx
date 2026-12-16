import { Ban, CheckCircle2, EyeOff, Eye, Leaf, MoreHorizontal, ShoppingCart, Sprout, XCircle } from 'lucide-react'
import { date, fmt, inr } from '../../lib/format.js'
import {
  categoryLabel, categoryOptions, changeListingStatus, isBoosted, listingPath, listingStatusLabels, statusChoices, unitLabel,
} from '../../lib/live.js'
import { useRows } from '../../lib/server.js'
import { StatusBadge } from '../../ui/Badge.jsx'
import { ListingCell, MoreNote, UserCell } from '../../ui/Live.jsx'
import { tableEmpty } from '../../ui/tableEmpty.jsx'
import { ListPage } from '../../ui/ListPage.jsx'
import { Menu } from '../../ui/Overlay.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'

function rowMenu(listing) {
  return (
    <Menu
      label={`Actions for listing ${listing.id}`}
      trigger={<MoreHorizontal className="size-4" aria-hidden="true" />}
      items={[
        { label: 'View Details', icon: Eye, to: listingPath(listing) },
        ...(listing.status === 'deleted' ? [] : [{ divider: true }]),
        ...statusChoices(listing).map((choice) => ({ ...choice, onClick: () => changeListingStatus([listing], choice.status) })),
      ]}
    />
  )
}

export default function ListingsList() {
  const result = useRows('/admin/listings/')
  const { rows } = result
  const byId = new Map(rows.map((l) => [l.id, l]))
  const count = (status) => rows.filter((l) => l.status === status).length
  const pick = (ids) => ids.map((id) => byId.get(id)).filter(Boolean)
  const districts = [...new Set(rows.map((l) => l.district).filter(Boolean))].sort()

  const columns = [
    { key: 'listing', label: 'Listing', render: (l) => <ListingCell listing={l} />, sort: (l) => l.title.toLowerCase(), csv: (l) => l.title },
    { key: 'qty', label: 'Quantity', align: 'right', render: (l) => `${fmt(l.quantity)} ${unitLabel(l.unit)}`, sort: (l) => l.quantity, csv: (l) => `${l.quantity} ${unitLabel(l.unit)}` },
    { key: 'price', label: 'Price', align: 'right', render: (l) => `${inr(l.price)}/${unitLabel(l.priceUnit ?? l.unit)}`, sort: (l) => l.pricePerQuintal ?? l.pricePerPiece, csv: (l) => `${l.price}/${unitLabel(l.priceUnit ?? l.unit)}` },
    { key: 'farmer', label: 'Farmer', render: (l) => <UserCell user={l.owner} />, sort: (l) => l.owner?.name ?? '', csv: (l) => l.owner?.name },
    { key: 'district', label: 'District', render: (l) => l.district || '—', sort: (l) => l.district },
    {
      key: 'status', label: 'Status', sort: (l) => l.status, csv: (l) => listingStatusLabels[l.status],
      render: (l) => (
        <span className="flex items-center gap-1.5">
          <StatusBadge status={l.status} label={listingStatusLabels[l.status]} />
          {isBoosted(l) && <span className="rounded-full bg-amber-100 px-1.5 text-[10px] font-bold text-amber-800">Boosted</span>}
        </span>
      ),
    },
    { key: 'contacts', label: 'Contacts', align: 'right', render: (l) => fmt(l.contacts), sort: (l) => l.contacts },
    { key: 'views', label: 'Views', align: 'right', render: (l) => fmt(l.views), sort: (l) => l.views },
    { key: 'createdAt', label: 'Posted', render: (l) => date(l.createdAt), sort: (l) => l.createdAt, csv: (l) => date(l.createdAt) },
    { key: 'actions', label: 'Actions', render: rowMenu, csv: false },
  ]

  return (
    <ListPage
      title="Crop Listings"
      subtitle="Listings go live as soon as farmers publish them. Hide or reject any that break the rules."
      crumbs={[['Dashboard', '/admin'], ['Crop Listings']]}
      noun="listings"
      exportName="crop-listings"
      rows={rows}
      dateField="createdAt"
      initialSort={{ key: 'createdAt', dir: 'desc' }}
      empty={tableEmpty(result, 'listings')}
      before={<MoreNote more={result.more} />}
      tabs={[
        { id: 'all', label: 'All', match: (l) => l.status !== 'deleted' },
        { id: 'active', label: 'Live', match: (l) => l.status === 'active' },
        { id: 'inactive', label: 'Hidden', match: (l) => l.status === 'inactive' },
        { id: 'rejected', label: 'Rejected', match: (l) => l.status === 'rejected' },
        { id: 'sold', label: 'Sold', match: (l) => l.status === 'sold' },
        { id: 'deleted', label: 'Deleted by Farmer', match: (l) => l.status === 'deleted' },
      ]}
      stats={
        <StatGrid className="sm:grid-cols-2 lg:grid-cols-5">
          <StatCard label="All Listings" value={fmt(rows.length - count('deleted'))} icon={Leaf} hint="not counting deleted" />
          <StatCard label="Live" value={fmt(count('active'))} icon={Sprout} tone="teal" to="?tab=active" />
          <StatCard label="Hidden" value={fmt(count('inactive'))} icon={EyeOff} tone="violet" to="?tab=inactive" />
          <StatCard label="Rejected" value={fmt(count('rejected'))} icon={XCircle} tone="red" to="?tab=rejected" />
          <StatCard label="Sold" value={fmt(count('sold'))} icon={ShoppingCart} tone="blue" to="?tab=sold" />
        </StatGrid>
      }
      searchPlaceholder="Search crop, variety, farmer, district, listing number…"
      searchText={(l) => `${l.id} #${l.id} ${l.title} ${l.variety} ${categoryLabel(l.category)} ${l.owner?.name ?? ''} ${l.owner?.phone ?? ''} ${l.district} ${l.location}`}
      filters={[
        { key: 'category', label: 'Crop', options: categoryOptions, quick: true },
        { key: 'district', label: 'District', options: districts, quick: true },
        { key: 'grade', label: 'Grade', options: ['Premium', 'A', 'B', 'C'] },
        { key: 'delivery', label: 'Delivery', options: [['pickup', 'Pickup only'], ['delivery', 'Delivery available'], ['both', 'Pickup & delivery']] },
      ]}
      checks={[
        { key: 'boosted', label: 'Boosted now', match: isBoosted },
        { key: 'contacted', label: 'Has contacts', match: (l) => l.contacts > 0 },
        { key: 'nophotos', label: 'Without photos', match: (l) => l.photos.length === 0 },
      ]}
      bulkActions={[
        { label: 'Make Live', icon: CheckCircle2, variant: 'outline', onClick: (ids) => changeListingStatus(pick(ids), 'active') },
        { label: 'Hide', icon: EyeOff, onClick: (ids) => changeListingStatus(pick(ids), 'inactive') },
        { label: 'Reject', icon: Ban, variant: 'danger-outline', onClick: (ids) => changeListingStatus(pick(ids), 'rejected') },
      ]}
      columns={columns}
    />
  )
}
