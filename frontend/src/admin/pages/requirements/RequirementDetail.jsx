import { ClipboardList, Handshake, IndianRupee, Timer } from 'lucide-react'
import { Link, Navigate, useParams } from 'react-router'
import { date, dateTime, fmt, inr } from '../../lib/format.js'
import {
  activityEvents, categoryLabel, changeRequirementStatus, listingPath, requirementChoices, requirementStatusLabels, sentence, unitLabel,
} from '../../lib/live.js'
import { useServer } from '../../lib/server.js'
import { Button, Card, Empty, InfoList, PageHeader } from '../../ui/basics.jsx'
import { StatusBadge } from '../../ui/Badge.jsx'
import { LoadError, Loading, Notice, UnlockExpiry, UserCell } from '../../ui/Live.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'
import { Timeline } from '../../ui/Timeline.jsx'

const crumbs = (last) => [['Dashboard', '/admin'], ['Buyer Requirements', '/admin/requirements'], [last]]

function OfferRow({ offer, unit }) {
  const withdrawn = offer.status === 'withdrawn'
  return (
    <li className={`py-3 ${withdrawn ? 'opacity-60' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <UserCell user={offer.farmer} />
        <span className="text-right text-sm">
          <span className="font-semibold text-gray-900">
            {inr(offer.price)}/{unit}
          </span>
          <span className="block text-xs text-gray-500">
            {fmt(offer.quantity)} {unit}
          </span>
        </span>
      </div>
      {offer.message && <p className="mt-2 text-sm whitespace-pre-line text-gray-700">{offer.message}</p>}
      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
        <StatusBadge status={withdrawn ? 'closed' : 'active'} label={withdrawn ? 'Withdrawn' : 'Active'} />
        <span>Sent {dateTime(offer.createdAt)}</span>
        {offer.updatedAt !== offer.createdAt && <span>Changed {dateTime(offer.updatedAt)}</span>}
        {offer.listing && (
          <Link to={listingPath(offer.listing)} className="font-semibold text-green-700 hover:underline">
            Listing #{offer.listing.id}: {offer.listing.title}
          </Link>
        )}
      </p>
    </li>
  )
}

export default function RequirementDetail() {
  const { id } = useParams()
  const valid = /^\d+$/.test(id)
  const { data, status, error, reload } = useServer(valid ? `/admin/requirements/${id}/` : null)
  if (!valid) return <Navigate to="/admin/requirements" replace />
  if (!data) {
    return (
      <div>
        <PageHeader title="Buyer Requirement" crumbs={crumbs(`#${id}`)} />
        <Card>{status === 'error' ? <LoadError error={error} onRetry={reload} /> : <Loading />}</Card>
      </div>
    )
  }

  const { requirement: r, offers, unlocks, activity } = data
  const unit = unitLabel(r.unit)
  const active = offers.filter((o) => o.status === 'active')

  return (
    <div>
      <PageHeader
        title={r.title}
        subtitle={`${categoryLabel(r.category)} · Requirement #${r.id}`}
        crumbs={crumbs(`#${r.id}`)}
        actions={requirementChoices(r).map((choice) => (
          <Button
            key={choice.status}
            icon={choice.icon}
            variant={choice.danger ? 'danger-outline' : choice.status === 'open' ? 'outline' : 'secondary'}
            onClick={() => changeRequirementStatus([r], choice.status)}
          >
            {choice.label}
          </Button>
        ))}
      />

      {r.status === 'hidden' && (
        <Notice tone="red">
          <strong>Hidden by staff:</strong> {sentence(r.hideReason)} Farmers cannot see it and the buyer cannot reopen it.
        </Notice>
      )}
      {r.status === 'expired' && <Notice>The needed-by date has passed, so farmers no longer see it. The buyer can change the date to put it live again.</Notice>}
      {r.status === 'closed' && <Notice tone="blue">Closed{r.closedAt ? ` on ${date(r.closedAt)}` : ''}. Farmers no longer see it; the buyer can reopen it.</Notice>}

      <StatGrid>
        <StatCard label="Status" value={<StatusBadge status={r.status} label={requirementStatusLabels[r.status]} />} icon={ClipboardList} />
        <StatCard label="Expected Price" value={r.price == null ? 'Open' : `${inr(r.price)}/${unit}`} icon={IndianRupee} tone="teal" />
        <StatCard label="Offers" value={fmt(active.length)} icon={Handshake} tone="violet" hint={offers.length > active.length ? `${offers.length - active.length} withdrawn` : 'active offers'} />
        <StatCard label="Numbers Unlocked" value={fmt(unlocks.length)} icon={Timer} tone="blue" hint="farmers the buyer contacted from here" />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="grid content-start gap-4">
          <Card title="Details">
            <InfoList
              columns={2}
              items={[
                ['Crop', categoryLabel(r.category)],
                ['Variety', r.variety || '—'],
                ['Quantity', `${fmt(r.quantity)} ${unit}`],
                ['Expected price', r.price == null ? 'Open to offers' : `${inr(r.price)}/${unit}`],
                ['Needed by', date(r.neededBy)],
                ['District', r.district],
                ['State', r.state],
                ['Posted', dateTime(r.createdAt)],
                ['Last changed', dateTime(r.updatedAt)],
              ]}
            />
            {r.note && (
              <div className="mt-4 border-t border-gray-100 pt-3">
                <p className="text-xs font-semibold text-gray-500">Note from the buyer</p>
                <p className="mt-1 text-sm whitespace-pre-line text-gray-800">{r.note}</p>
              </div>
            )}
          </Card>
          <Card title="Buyer">
            <UserCell user={r.buyer} />
            {r.buyer?.blocked && <p className="mt-2 text-xs font-semibold text-red-600">This buyer is blocked.</p>}
          </Card>
          <Card title="Staff Activity">
            <Timeline events={activityEvents(activity)} empty="No staff actions yet." />
          </Card>
        </div>
        <div className="grid content-start gap-4">
          <Card title="Offers From Farmers" subtitle="Farmers never see the buyer's number">
            {offers.length ? (
              <ul className="divide-y divide-gray-100">
                {offers.map((offer) => (
                  <OfferRow key={offer.id} offer={offer} unit={unit} />
                ))}
              </ul>
            ) : (
              <Empty icon={Handshake} title="No offers yet" />
            )}
          </Card>
          <Card title="Farmers the Buyer Contacted" subtitle="Each number stays visible to the buyer for 15 days">
            {unlocks.length ? (
              <ul className="divide-y divide-gray-100">
                {unlocks.map((u) => (
                  <li key={u.id} className="flex items-center justify-between gap-3 py-2.5">
                    <UserCell user={u.farmer} />
                    <span className="text-right text-xs text-gray-500">
                      {date(u.createdAt)}
                      <br />
                      <UnlockExpiry unlock={u} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty icon={Timer} title="No numbers unlocked yet" />
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
