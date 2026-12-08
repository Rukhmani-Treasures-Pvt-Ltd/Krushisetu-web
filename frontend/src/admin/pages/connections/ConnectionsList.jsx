import { ArrowLeftRight, Check, CheckCircle2, Eye, Handshake, Lock, MessageCircle, MoreHorizontal, X, XCircle } from 'lucide-react'
import { useDb } from '../../lib/db.js'
import { cropName } from '../../lib/derive.js'
import { date, fmt } from '../../lib/format.js'
import { rejectRequests, setConnectionStatus } from '../../lib/connectionActions.js'
import { businessTypes, crops, districtNames } from '../../lib/reference.js'
import { Button } from '../../ui/basics.jsx'
import { Pill, StatusBadge } from '../../ui/Badge.jsx'
import { IdLink, PersonCell } from '../../ui/cells.jsx'
import { ListPage } from '../../ui/ListPage.jsx'
import { Menu } from '../../ui/Overlay.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'

const statuses = [['connected', 'Connected'], ['in_discussion', 'In Discussion'], ['requested', 'Pending'], ['closed', 'Closed'], ['cancelled', 'Cancelled']]
const types = [['direct', 'Direct'], ['requirement', 'Requirement'], ['referral', 'Referral']]

function rowMenu(c) {
  return (
    <Menu
      label={`Actions for ${c.id}`}
      trigger={<MoreHorizontal className="size-4" aria-hidden="true" />}
      items={[
        { label: 'View Details', icon: Eye, to: `/admin/connections/${c.id}` },
        { label: 'Follow-ups', icon: MessageCircle, to: `/admin/connections/${c.id}?tab=followups` },
        c.status === 'requested' && { label: 'Approve Request', icon: Check, onClick: () => setConnectionStatus([c.id], 'connected') },
        ['connected', 'in_discussion'].includes(c.status) && { label: 'Mark Deal Closed', icon: Lock, onClick: () => setConnectionStatus([c.id], 'closed', { stage: 'Deal Closed' }) },
        !['cancelled', 'closed'].includes(c.status) && { label: 'Cancel Connection', icon: X, danger: true, onClick: () => rejectRequests([c.id]) },
      ]}
    />
  )
}

// All connections (CN01/CN02), or the request queue (CN06) when mode="requests".
export default function ConnectionsList({ mode }) {
  const db = useDb()
  const people = new Map(db.users.map((u) => [u.id, u]))
  const requests = mode === 'requests'
  const rows = [...db.connections].reverse()
  const count = (s) => db.connections.filter((c) => c.status === s).length
  const farmerOf = (c) => people.get(c.farmerId)
  const buyerOf = (c) => people.get(c.buyerId)

  const columns = [
    ...(requests ? [] : [{ key: 'id', label: 'ID', render: (c) => <IdLink to={`/admin/connections/${c.id}`}>{c.id}</IdLink>, sort: (c) => c.id }]),
    { key: 'farmer', label: requests ? 'From / Farmer' : 'Farmer (Seller)', render: (c) => <PersonCell user={farmerOf(c)} sub={farmerOf(c)?.district} />, csv: (c) => farmerOf(c)?.name },
    { key: 'arrow', label: '', render: () => <ArrowLeftRight className="size-4 text-gray-400" aria-hidden="true" />, csv: false },
    { key: 'buyer', label: 'Buyer', render: (c) => <PersonCell user={buyerOf(c)} sub={buyerOf(c)?.company} />, csv: (c) => buyerOf(c)?.company },
    { key: 'crop', label: 'Crop', render: (c) => cropName(c.crop), sort: (c) => cropName(c.crop), csv: (c) => cropName(c.crop) },
    { key: 'qty', label: 'Quantity', render: (c) => `${fmt(c.quantity)} ${c.unit}`, sort: (c) => c.quantity, align: 'right', csv: (c) => `${c.quantity} ${c.unit}` },
    ...(requests ? [{ key: 'by', label: 'Requested By', render: (c) => <Pill tone={c.initiatedBy === 'buyer' ? 'blue' : 'green'}>{c.initiatedBy === 'buyer' ? 'Buyer' : c.initiatedBy === 'admin' ? 'Admin' : 'Farmer'}</Pill>, csv: (c) => c.initiatedBy }] : []),
    { key: 'status', label: 'Status', render: (c) => <StatusBadge status={c.status} />, sort: (c) => c.status },
    { key: 'date', label: requests ? 'Requested On' : 'Connected On', render: (c) => date(c.createdAt), sort: (c) => c.createdAt, csv: (c) => date(c.createdAt) },
    requests
      ? {
          key: 'decide', label: 'Action', csv: false,
          render: (c) =>
            c.status === 'requested' ? (
              <span className="flex gap-1">
                <Button size="sm" variant="outline" icon={Check} onClick={() => setConnectionStatus([c.id], 'connected')}>
                  Approve
                </Button>
                <Button size="sm" variant="danger-outline" icon={X} onClick={() => rejectRequests([c.id])}>
                  Reject
                </Button>
              </span>
            ) : (
              <IdLink to={`/admin/connections/${c.id}`}>{c.id}</IdLink>
            ),
        }
      : { key: 'actions', label: 'Actions', render: rowMenu, csv: false },
  ]

  return (
    <ListPage
      title={requests ? 'Connection Requests' : 'Connections'}
      subtitle={requests ? 'Approve or reject requests between farmers and buyers.' : 'View and manage all farmer–buyer connections.'}
      crumbs={[['Dashboard', '/admin'], ['Connections', requests ? '/admin/connections' : undefined], requests && ['Requests']].filter(Boolean)}
      addTo={requests ? undefined : '/admin/connections/new'}
      addLabel="Create Connection"
      noun={requests ? 'requests' : 'connections'}
      exportName={requests ? 'connection-requests' : 'connections'}
      rows={rows}
      dateField="createdAt"
      tabs={
        requests
          ? [
              { id: 'incoming', label: 'Incoming', match: (c) => c.status === 'requested' && c.initiatedBy === 'buyer' },
              { id: 'outgoing', label: 'Outgoing', match: (c) => c.status === 'requested' && c.initiatedBy !== 'buyer' },
              { id: 'responded', label: 'Responded', match: (c) => c.status !== 'requested' && (c.initiatedBy === 'buyer' || c.updatedAt !== c.createdAt) },
            ]
          : undefined
      }
      stats={
        requests ? null : (
          <StatGrid className="sm:grid-cols-2 lg:grid-cols-5">
            <StatCard label="Total" value={fmt(db.connections.length)} icon={Handshake} />
            <StatCard label="Active" value={fmt(count('connected'))} icon={CheckCircle2} tone="teal" to="/admin/connections?status=connected" />
            <StatCard label="In Discussion" value={fmt(count('in_discussion'))} icon={MessageCircle} tone="amber" to="/admin/connections?status=in_discussion" />
            <StatCard label="Closed" value={fmt(count('closed'))} icon={Lock} tone="blue" to="/admin/connections?status=closed" />
            <StatCard label="Cancelled" value={fmt(count('cancelled'))} icon={XCircle} tone="red" to="/admin/connections?status=cancelled" />
          </StatGrid>
        )
      }
      searchPlaceholder="Search by farmer, buyer, crop, ID…"
      searchText={(c) => `${c.id} ${farmerOf(c)?.name ?? ''} ${buyerOf(c)?.name ?? ''} ${buyerOf(c)?.company ?? ''} ${cropName(c.crop)}`}
      filters={[
        { key: 'crop', label: 'Crop', options: crops.map((c) => [c.id, c.name]), quick: true },
        ...(requests ? [] : [{ key: 'status', label: 'Status', options: statuses, quick: true }]),
        { key: 'district', label: 'Farmer District', options: districtNames, match: (c, v) => farmerOf(c)?.district === v },
        { key: 'buyerType', label: 'Buyer Type', options: businessTypes, match: (c, v) => buyerOf(c)?.businessType === v },
        { key: 'type', label: 'Connection Type', options: types },
        { key: 'farmerPlan', label: 'Farmer Plan', options: db.plans.map((p) => [p.id, p.name]), match: (c, v) => farmerOf(c)?.planId === v },
        { key: 'buyerPlan', label: 'Buyer Plan', options: db.plans.map((p) => [p.id, p.name]), match: (c, v) => buyerOf(c)?.planId === v },
        { key: 'source', label: 'Source', options: [['listing', 'From a listing'], ['requirement', 'From a requirement'], ['manual', 'Added by admin']], match: (c, v) => (v === 'listing' ? Boolean(c.listingId) : v === 'requirement' ? Boolean(c.requirementId) : c.initiatedBy === 'admin') },
      ]}
      checks={[
        { key: 'big', label: 'Only high value (≥ 10 Ton)', match: (c) => c.unit === 'Ton' && c.quantity >= 10 },
        { key: 'followup', label: 'Only pending follow-ups', match: (c) => c.followUps.some((f) => f.status === 'pending') },
      ]}
      bulkActions={
        requests
          ? [
              { label: 'Approve', icon: Check, variant: 'primary', onClick: (ids) => setConnectionStatus(ids, 'connected') },
              { label: 'Reject', icon: X, variant: 'danger-outline', onClick: rejectRequests },
            ]
          : [{ label: 'Mark Deal Closed', icon: Lock, onClick: (ids) => setConnectionStatus(ids, 'closed', { stage: 'Deal Closed' }) }]
      }
      columns={columns}
    />
  )
}
