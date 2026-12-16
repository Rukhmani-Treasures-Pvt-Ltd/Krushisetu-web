import { useState } from 'react'
import { ExternalLink, Eye, Handshake, Sprout } from 'lucide-react'
import { Navigate, useParams } from 'react-router'
import { date, dateTime, fmt, inr } from '../../lib/format.js'
import {
  activityEvents, categoryLabel, changeListingStatus, isBoosted, listingStatusLabels, sentence, statusChoices, unitLabel,
} from '../../lib/live.js'
import { useServer } from '../../lib/server.js'
import { Button, Card, Empty, InfoList, PageHeader } from '../../ui/basics.jsx'
import { StatusBadge } from '../../ui/Badge.jsx'
import { LoadError, Loading, Notice, UnlockExpiry, UserCell } from '../../ui/Live.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'
import { Timeline } from '../../ui/Timeline.jsx'

const deliveryLabels = { pickup: 'Pickup only', delivery: 'Delivery available', both: 'Pickup & delivery' }
const crumbs = (last) => [['Dashboard', '/admin'], ['Crop Listings', '/admin/listings'], [last]]

function Photos({ photos, title }) {
  const [index, setIndex] = useState(0)
  if (!photos.length) return <Empty icon={Sprout} title="No photos" />
  const current = photos[Math.min(index, photos.length - 1)]
  return (
    <div>
      <a href={current} target="_blank" rel="noreferrer" title="Open full size">
        <img src={current} alt={title} className="aspect-4/3 w-full rounded-xl bg-gray-100 object-cover" />
      </a>
      {photos.length > 1 && (
        <div className="mt-2 flex gap-2">
          {photos.map((photo, i) => (
            <button
              key={photo}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Photo ${i + 1}`}
              aria-pressed={i === index}
              className={`size-14 overflow-hidden rounded-lg ring-2 ${i === index ? 'ring-green-700' : 'ring-transparent hover:ring-gray-300'}`}
            >
              <img src={photo} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default function ListingDetail() {
  const { id } = useParams()
  const valid = /^\d+$/.test(id)
  const { data, status, error, reload } = useServer(valid ? `/admin/listings/${id}/` : null)
  if (!valid) return <Navigate to="/admin/listings" replace />
  if (!data) {
    return (
      <div>
        <PageHeader title="Crop Listing" crumbs={crumbs(`#${id}`)} />
        <Card>{status === 'error' ? <LoadError error={error} onRetry={reload} /> : <Loading />}</Card>
      </div>
    )
  }

  const { listing, unlocks, activity } = data
  const unit = unitLabel(listing.unit)
  const priceUnit = unitLabel(listing.priceUnit ?? listing.unit)
  const perBase = listing.pricePerQuintal != null ? `${inr(listing.pricePerQuintal)} per quintal` : `${inr(listing.pricePerPiece)} per piece`
  const boosted = isBoosted(listing)

  return (
    <div>
      <PageHeader
        title={listing.title}
        subtitle={`${categoryLabel(listing.category)} · Listing #${listing.id}`}
        crumbs={crumbs(`#${listing.id}`)}
        actions={
          <>
            {listing.status === 'active' && (
              <a
                href={`/explore?listing=${listing.id}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-800 hover:bg-gray-50"
              >
                <ExternalLink className="size-4" aria-hidden="true" />
                View on Website
              </a>
            )}
            {statusChoices(listing).map((choice) => (
              <Button
                key={choice.status}
                icon={choice.icon}
                variant={choice.danger ? 'danger-outline' : choice.status === 'active' ? 'outline' : 'secondary'}
                onClick={() => changeListingStatus([listing], choice.status)}
              >
                {choice.label}
              </Button>
            ))}
          </>
        }
      />

      {listing.status === 'rejected' && (
        <Notice tone="red">
          <strong>Rejected:</strong> {sentence(listing.rejectReason)} The farmer sees this reason. If they edit the listing it goes live again.
        </Notice>
      )}
      {listing.status === 'inactive' && <Notice>Hidden by staff. Buyers cannot see it; the farmer still can.</Notice>}
      {listing.status === 'deleted' && <Notice tone="blue">The farmer deleted this listing. It is kept for history and cannot be changed.</Notice>}

      <StatGrid>
        <StatCard label="Status" value={<StatusBadge status={listing.status} label={listingStatusLabels[listing.status]} />} icon={Sprout} />
        <StatCard label="Price" value={`${inr(listing.price)}/${priceUnit}`} icon={Sprout} tone="teal" hint={perBase} />
        <StatCard label="Views" value={fmt(listing.views)} icon={Eye} tone="blue" />
        <StatCard label="Contacts" value={fmt(listing.contacts)} icon={Handshake} tone="violet" hint="buyers who got the number here" />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="grid content-start gap-4">
          <Card title="Photos">
            <Photos photos={listing.photos} title={listing.title} />
          </Card>
          <Card title="Farmer">
            <UserCell user={listing.owner} />
            {listing.owner?.blocked && <p className="mt-2 text-xs font-semibold text-red-600">This farmer is blocked.</p>}
          </Card>
        </div>
        <div className="grid content-start gap-4">
          <Card title="Details">
            <InfoList
              columns={2}
              items={[
                ['Crop', categoryLabel(listing.category)],
                ['Variety', listing.variety],
                ['Grade', listing.grade],
                ['Quantity', `${fmt(listing.quantity)} ${unit}`],
                ['Price', `${inr(listing.price)}/${priceUnit}`],
                ['Negotiable', listing.negotiable ? 'Yes' : 'No'],
                ['Delivery', deliveryLabels[listing.delivery]],
                ['Taluka', listing.taluka || '—'],
                ['District', listing.district],
                ['State', listing.state],
                ['Location', listing.location],
                ['Boost', boosted ? `${listing.boostPlan} until ${dateTime(listing.boostedUntil)}` : 'None'],
                ['Posted', dateTime(listing.createdAt)],
                ['Last changed', dateTime(listing.updatedAt)],
              ]}
            />
            {listing.description && (
              <div className="mt-4 border-t border-gray-100 pt-3">
                <p className="text-xs font-semibold text-gray-500">Description</p>
                <p className="mt-1 text-sm whitespace-pre-line text-gray-800">{listing.description}</p>
              </div>
            )}
          </Card>
          <Card title="Buyers Who Got the Number Here" subtitle="One unlock covers all of a farmer's listings for 15 days">
            {unlocks.length ? (
              <ul className="divide-y divide-gray-100">
                {unlocks.map((u) => (
                  <li key={u.id} className="flex items-center justify-between gap-3 py-2.5">
                    <UserCell user={u.buyer} />
                    <span className="text-right text-xs text-gray-500">
                      {date(u.createdAt)}
                      <br />
                      <UnlockExpiry unlock={u} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty icon={Handshake} title="No buyers yet" />
            )}
          </Card>
          <Card title="Staff Activity">
            <Timeline events={activityEvents(activity)} empty="No staff actions yet." />
          </Card>
        </div>
      </div>
    </div>
  )
}
