import { useState } from 'react'
import { Check, CheckCircle2, Clock, Copy, Eye, EyeOff, Handshake, MessageCircle, MoreHorizontal, Pencil, ShoppingCart, Sprout, Trash2, X } from 'lucide-react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { useDb } from '../../lib/db.js'
import { cropName } from '../../lib/derive.js'
import { date, dateTime, fmt, inr } from '../../lib/format.js'
import { approveListings, deleteListing, listingPhotos, rejectListings, setListingStatus } from '../../lib/listingActions.js'
import { toast } from '../../lib/toast.js'
import { useParam } from '../../lib/useParam.js'
import { Button, Card, Empty, InfoList, LinkButton, PageHeader } from '../../ui/basics.jsx'
import { Pill, StatusBadge } from '../../ui/Badge.jsx'
import { IdLink, PersonCell } from '../../ui/cells.jsx'
import { DataTable } from '../../ui/DataTable.jsx'
import { Menu } from '../../ui/Overlay.jsx'
import { StatCard } from '../../ui/StatCard.jsx'
import { Tabs } from '../../ui/Tabs.jsx'
import { Timeline } from '../../ui/Timeline.jsx'

// One listing (C04) with its inquiries and connections (C07).
export default function ListingDetail() {
  const { id } = useParams()
  const db = useDb()
  const navigate = useNavigate()
  const [tab, setTab] = useParam('tab', 'details')
  const [photo, setPhoto] = useState(0)
  const listing = db.listings.find((l) => l.id === id)
  if (!listing) return <Navigate to="/admin/listings" replace />

  const people = new Map(db.users.map((u) => [u.id, u]))
  const farmer = people.get(listing.farmerId)
  const plan = db.plans.find((p) => p.id === farmer?.planId)
  const photos = listingPhotos(listing)
  const connections = db.connections.filter((c) => c.listingId === listing.id).reverse()
  const title = `${cropName(listing.crop)} – ${listing.variety}`

  const log = [
    { at: listing.createdAt, kind: 'listing', title: listing.addedByAdmin ? 'Listing added by admin' : 'Listing created', text: `${fmt(listing.quantity)} ${listing.unit} at ${inr(listing.price)} / ${listing.unit}` },
    listing.reviewedAt && { at: listing.reviewedAt, kind: listing.status === 'rejected' ? 'note' : 'join', title: listing.status === 'rejected' ? 'Rejected' : 'Approved', text: listing.rejectReason || 'Listing verified by admin' },
    ...connections.map((c) => ({ at: c.createdAt, kind: 'connection', title: 'Buyer inquiry', text: `${people.get(c.buyerId)?.company ?? 'Buyer'} – ${fmt(c.quantity)} ${c.unit}`, link: `/admin/connections/${c.id}` })),
  ]
    .filter(Boolean)
    .sort((a, b) => b.at.localeCompare(a.at))

  return (
    <div>
      <PageHeader
        title="Crop Listing Details"
        crumbs={[['Dashboard', '/admin'], ['Crop Listings', '/admin/listings'], [listing.id]]}
        actions={
          <>
            <LinkButton to={`/admin/listings/${listing.id}/edit`} variant="secondary" icon={Pencil}>
              Edit
            </LinkButton>
            {listing.status !== 'active' && listing.status !== 'sold' && (
              <Button variant="outline" icon={Check} onClick={() => approveListings([listing.id])}>
                Approve
              </Button>
            )}
            {listing.status !== 'rejected' && (
              <Button variant="danger-outline" icon={X} onClick={() => rejectListings([listing.id])}>
                Reject
              </Button>
            )}
            <Button
              variant="secondary"
              icon={Copy}
              onClick={() => {
                navigator.clipboard?.writeText(`${location.origin}/admin/listings/${listing.id}`)
                toast('Link to this listing copied')
              }}
            >
              Copy Link
            </Button>
            <Menu
              label="More actions"
              trigger={<MoreHorizontal className="size-4" aria-hidden="true" />}
              triggerClass="grid size-10 place-items-center rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              items={[
                listing.status === 'active' && { label: 'Mark as Sold', icon: ShoppingCart, onClick: () => setListingStatus([listing.id], 'sold') },
                listing.status === 'active' && { label: 'Mark Inactive', icon: EyeOff, onClick: () => setListingStatus([listing.id], 'inactive') },
                { label: 'Create Connection', icon: Handshake, to: `/admin/connections/new?listing=${listing.id}` },
                { divider: true },
                { label: 'Delete Listing', icon: Trash2, danger: true, onClick: () => deleteListing(listing, () => navigate('/admin/listings')) },
              ]}
            />
          </>
        }
      />

      <Card className="mb-4" bodyClass="grid gap-6 p-5 lg:grid-cols-[minmax(0,22rem)_1fr]">
        <div>
          <div className="aspect-4/3 overflow-hidden rounded-xl bg-green-50">
            {photos.length ? (
              <img src={photos[photo]} alt={title} className="size-full object-cover" />
            ) : (
              <Sprout className="m-auto mt-16 size-14 text-green-300" aria-hidden="true" />
            )}
          </div>
          {photos.length > 1 && (
            <div className="mt-2 flex gap-2">
              {photos.map((src, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setPhoto(i)}
                  aria-label={`Photo ${i + 1}`}
                  aria-pressed={i === photo}
                  className={`size-14 overflow-hidden rounded-lg ring-2 ${i === photo ? 'ring-green-700' : 'ring-transparent opacity-70 hover:opacity-100'}`}
                >
                  <img src={src} alt="" className="size-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-bold text-gray-900">{title}</h2>
            <StatusBadge status={listing.status} />
            {listing.verified && <StatusBadge status="verified" />}
          </div>
          <p className="mt-1 font-mono text-xs text-gray-500">Listing ID: {listing.id}</p>
          {listing.status === 'rejected' && listing.rejectReason && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Rejected: {listing.rejectReason}</p>}
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              ['Quantity', `${fmt(listing.quantity)} ${listing.unit}`],
              ['Price', `${inr(listing.price)} / ${listing.unit}`],
              ['Crop Category', listing.category],
              ['Posted On', date(listing.createdAt)],
              ['Quality', listing.grade],
              ['Available', `${date(listing.availableFrom)} – ${date(listing.availableTill)}`],
              ['Views', fmt(listing.views)],
              ['Inquiries', fmt(Math.max(listing.inquiries, connections.length))],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-gray-500">{label}</dt>
                <dd className="text-sm font-semibold text-gray-900">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 p-3">
            <PersonCell user={farmer} sub={farmer ? `${farmer.id} · ${farmer.district}, Maharashtra` : ''} />
            <div className="text-sm">
              <span className="text-gray-500">Plan </span>
              <Pill tone="green">{plan?.name ?? 'Free Plan'}</Pill>
            </div>
            {listing.negotiable && <Pill tone="blue">Price negotiable</Pill>}
          </div>
        </div>
      </Card>

      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        label="Listing sections"
        tabs={[
          { id: 'details', label: 'Details' },
          { id: 'farmer', label: 'Farmer Info' },
          { id: 'inquiries', label: 'Inquiries', count: connections.length },
          { id: 'activity', label: 'Activity Log' },
        ]}
      />

      {tab === 'details' && (
        <Card title="Description">
          <p className="text-sm whitespace-pre-line text-gray-700">{listing.description || 'No description added.'}</p>
        </Card>
      )}
      {tab === 'farmer' && farmer && (
        <Card title="Farmer Information" action={<LinkButton to={`/admin/farmers/${farmer.id}`} variant="secondary" size="sm">Open Profile</LinkButton>}>
          <InfoList
            columns={2}
            items={[
              ['Name', farmer.name],
              ['Farmer ID', farmer.id],
              ['Mobile', `+91 ${farmer.phone}`],
              ['Location', `${farmer.village}, ${farmer.taluka}, ${farmer.district}`],
              ['Land', `${farmer.landAcres} acres`],
              ['Irrigation', farmer.irrigation],
              ['Status', <StatusBadge key="s" status={farmer.status} />],
              ['Verified', farmer.verified ? 'Yes' : 'No'],
            ]}
          />
        </Card>
      )}
      {tab === 'inquiries' && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Total Inquiries" value={fmt(connections.length)} icon={MessageCircle} />
            <StatCard label="Connections" value={fmt(connections.filter((c) => c.status === 'connected').length)} icon={Handshake} tone="blue" />
            <StatCard label="Pending" value={fmt(connections.filter((c) => c.status === 'requested' || c.status === 'in_discussion').length)} icon={Clock} tone="amber" />
            <StatCard label="Closed" value={fmt(connections.filter((c) => c.status === 'closed').length)} icon={CheckCircle2} tone="teal" />
          </div>
          <Card bodyClass="" title="Listing Inquiries">
            <div className="pt-3">
              <DataTable
                noun="inquiries"
                rows={connections}
                empty={<Empty icon={Eye} title="No inquiries yet" text="Buyers who contact the farmer about this listing appear here." />}
                columns={[
                  { key: 'buyer', label: 'Buyer', render: (c) => <PersonCell user={people.get(c.buyerId)} /> },
                  { key: 'company', label: 'Company', render: (c) => people.get(c.buyerId)?.company },
                  { key: 'qty', label: 'Requirement', render: (c) => `${fmt(c.quantity)} ${c.unit}`, align: 'right' },
                  { key: 'date', label: 'Enquiry Date', render: (c) => dateTime(c.createdAt) },
                  { key: 'status', label: 'Status', render: (c) => <StatusBadge status={c.status} /> },
                  { key: 'id', label: 'Connection', render: (c) => <IdLink to={`/admin/connections/${c.id}`}>{c.id}</IdLink> },
                ]}
              />
            </div>
          </Card>
        </div>
      )}
      {tab === 'activity' && (
        <Card title="Activity Log">
          <Timeline events={log} />
        </Card>
      )}
    </div>
  )
}
