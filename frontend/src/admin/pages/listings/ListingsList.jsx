import { Check, Clock, Eye, EyeOff, Leaf, MoreHorizontal, Pencil, ShoppingCart, Sprout, Timer, Trash2, X, XCircle } from 'lucide-react'
import { useDb } from '../../lib/db.js'
import { cropName } from '../../lib/derive.js'
import { date, fmt, inr } from '../../lib/format.js'
import { approveListings, deleteListing, rejectListings, setListingStatus } from '../../lib/listingActions.js'
import { cropCategories, crops, districtNames, districts, grades } from '../../lib/reference.js'
import { Button } from '../../ui/basics.jsx'
import { StatusBadge } from '../../ui/Badge.jsx'
import { CropCell, IdLink, PersonCell } from '../../ui/cells.jsx'
import { ListPage } from '../../ui/ListPage.jsx'
import { Menu } from '../../ui/Overlay.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'

const statuses = [['active', 'Active'], ['pending', 'Pending'], ['rejected', 'Rejected'], ['expired', 'Expired'], ['inactive', 'Inactive'], ['sold', 'Sold']]
const talukas = districtNames.flatMap((d) => Object.keys(districts[d]).map((t) => [t, `${t} (${d})`]))

function rowMenu(listing) {
  return (
    <Menu
      label={`Actions for ${listing.id}`}
      trigger={<MoreHorizontal className="size-4" aria-hidden="true" />}
      items={[
        { label: 'View Details', icon: Eye, to: `/admin/listings/${listing.id}` },
        { label: 'Edit', icon: Pencil, to: `/admin/listings/${listing.id}/edit` },
        listing.status !== 'active' && { label: 'Approve', icon: Check, onClick: () => approveListings([listing.id]) },
        listing.status !== 'rejected' && { label: 'Reject', icon: X, onClick: () => rejectListings([listing.id]) },
        listing.status === 'active' && { label: 'Mark as Sold', icon: ShoppingCart, onClick: () => setListingStatus([listing.id], 'sold') },
        listing.status === 'active' && { label: 'Mark Inactive', icon: EyeOff, onClick: () => setListingStatus([listing.id], 'inactive') },
        { divider: true },
        { label: 'Delete', icon: Trash2, danger: true, onClick: () => deleteListing(listing) },
      ]}
    />
  )
}

// All crop listings (C01, C02, C06) or the verification queue (C05) when mode="verify".
export default function ListingsList({ mode }) {
  const db = useDb()
  const people = new Map(db.users.map((u) => [u.id, u]))
  const rows = [...db.listings].reverse()
  const count = (status) => db.listings.filter((l) => l.status === status).length
  const verify = mode === 'verify'

  const columns = [
    { key: 'crop', label: 'Crop', render: (l) => <CropCell crop={l.crop} sub={l.variety} to={`/admin/listings/${l.id}`} />, sort: (l) => cropName(l.crop), csv: (l) => `${cropName(l.crop)} (${l.variety})` },
    { key: 'qty', label: 'Quantity', render: (l) => `${fmt(l.quantity)} ${l.unit}`, sort: (l) => l.quantity, align: 'right', csv: (l) => `${l.quantity} ${l.unit}` },
    { key: 'price', label: `Price (₹/unit)`, render: (l) => inr(l.price), sort: (l) => l.price, align: 'right', csv: (l) => l.price },
    { key: 'farmer', label: 'Farmer', render: (l) => <PersonCell user={people.get(l.farmerId)} />, csv: (l) => people.get(l.farmerId)?.name },
    { key: 'district', label: 'District', render: (l) => l.district, sort: (l) => l.district },
    { key: 'status', label: 'Status', render: (l) => <StatusBadge status={l.status} />, sort: (l) => l.status },
    { key: 'posted', label: 'Posted On', render: (l) => date(l.createdAt), sort: (l) => l.createdAt, csv: (l) => date(l.createdAt) },
    verify
      ? {
          key: 'review', label: 'Actions', csv: false,
          render: (l) =>
            l.status === 'pending' ? (
              <span className="flex gap-1">
                <Button size="sm" variant="outline" icon={Check} onClick={() => approveListings([l.id])} aria-label={`Approve ${l.id}`}>
                  Approve
                </Button>
                <Button size="sm" variant="danger-outline" icon={X} onClick={() => rejectListings([l.id])} aria-label={`Reject ${l.id}`}>
                  Reject
                </Button>
              </span>
            ) : (
              <IdLink to={`/admin/listings/${l.id}`}>{l.id}</IdLink>
            ),
        }
      : { key: 'actions', label: 'Actions', render: rowMenu, csv: false },
  ]

  return (
    <ListPage
      title={verify ? 'Crop Verification' : 'Crop Listings'}
      subtitle={verify ? 'Review and verify new crop listings before buyers see them.' : 'View and manage all crop listings on the platform.'}
      crumbs={[['Dashboard', '/admin'], ['Crop Listings', verify ? '/admin/listings' : undefined], verify && ['Verification']].filter(Boolean)}
      addTo={verify ? undefined : '/admin/listings/new'}
      addLabel="Add Crop Listing"
      noun="listings"
      exportName={verify ? 'listings-verification' : 'crop-listings'}
      rows={rows}
      dateField="createdAt"
      tabs={
        verify
          ? [
              { id: 'pending', label: 'Pending', match: (l) => l.status === 'pending' },
              { id: 'approved', label: 'Approved', match: (l) => l.status === 'active' && l.reviewedAt },
              { id: 'rejected', label: 'Rejected', match: (l) => l.status === 'rejected' },
              { id: 'all', label: 'All' },
            ]
          : undefined
      }
      stats={
        <StatGrid className="sm:grid-cols-2 lg:grid-cols-5">
          <StatCard label="Total Listings" value={fmt(db.listings.length)} icon={Leaf} />
          <StatCard label="Active" value={fmt(count('active'))} icon={Sprout} tone="teal" to="/admin/listings?status=active" />
          <StatCard label="Pending" value={fmt(count('pending'))} icon={Clock} tone="amber" to="/admin/listings/verification" />
          <StatCard label="Rejected" value={fmt(count('rejected'))} icon={XCircle} tone="red" to="/admin/listings?status=rejected" />
          <StatCard label="Expired" value={fmt(count('expired'))} icon={Timer} tone="violet" to="/admin/listings?status=expired" />
        </StatGrid>
      }
      searchPlaceholder="Search crop, farmer, variety, listing ID…"
      searchText={(l) => `${l.id} ${cropName(l.crop)} ${l.variety} ${people.get(l.farmerId)?.name ?? ''} ${l.district}`}
      filters={[
        { key: 'crop', label: 'Crop', options: crops.map((c) => [c.id, c.name]), quick: true },
        { key: 'district', label: 'District', options: districtNames, quick: true },
        ...(verify ? [] : [{ key: 'status', label: 'Status', options: statuses, quick: true }]),
        { key: 'taluka', label: 'Taluka', options: talukas },
        { key: 'category', label: 'Crop Category', options: cropCategories },
        { key: 'grade', label: 'Quality / Grade', options: grades },
        { key: 'qty', label: 'Quantity', options: [['0-10', 'Up to 10'], ['10-50', '10 – 50'], ['50-100000', 'Above 50']], match: (l, v) => { const [a, b] = v.split('-').map(Number); return l.quantity > a && l.quantity <= b } },
        { key: 'price', label: 'Price (₹/unit)', options: [['0-10000', 'Below ₹10,000'], ['10000-25000', '₹10,000 – ₹25,000'], ['25000-50000', '₹25,000 – ₹50,000'], ['50000-1000000', 'Above ₹50,000']], match: (l, v) => { const [a, b] = v.split('-').map(Number); return l.price >= a && l.price < b } },
        { key: 'plan', label: 'Farmer Plan', options: db.plans.map((p) => [p.id, p.name]), match: (l, v) => people.get(l.farmerId)?.planId === v },
      ]}
      checks={[
        { key: 'verified', label: 'Verified only', match: (l) => l.verified },
        { key: 'photos', label: 'With photos', match: (l) => l.photos > 0 || l.photoUrls?.length },
        { key: 'negotiable', label: 'Price negotiable', match: (l) => l.negotiable },
      ]}
      bulkActions={[
        { label: 'Approve', icon: Check, variant: 'primary', onClick: approveListings },
        { label: 'Reject', icon: X, variant: 'danger-outline', onClick: rejectListings },
        { label: 'Mark Inactive', icon: EyeOff, onClick: (ids) => setListingStatus(ids, 'inactive') },
      ]}
      columns={columns}
    />
  )
}
