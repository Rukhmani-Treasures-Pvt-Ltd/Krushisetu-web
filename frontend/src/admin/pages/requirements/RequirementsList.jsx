import { useState } from 'react'
import { CheckCircle2, Clock, Eye, Lock, MoreHorizontal, Pencil, RefreshCw, ShoppingBasket, Star, Timer, Trash2 } from 'lucide-react'
import { useDb } from '../../lib/db.js'
import { cropName } from '../../lib/derive.js'
import { date, DAY, fmt, inr } from '../../lib/format.js'
import { deleteRequirement, setRequirementStatus } from '../../lib/listingActions.js'
import { cropCategories, crops, districtNames, grades } from '../../lib/reference.js'
import { Pill, StatusBadge } from '../../ui/Badge.jsx'
import { CropCell, PersonCell } from '../../ui/cells.jsx'
import { ListPage } from '../../ui/ListPage.jsx'
import { Menu } from '../../ui/Overlay.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'

const statuses = [['open', 'Open'], ['matched', 'Matched'], ['in_progress', 'In Progress'], ['closed', 'Closed']]

function rowMenu(q) {
  return (
    <Menu
      label={`Actions for ${q.id}`}
      trigger={<MoreHorizontal className="size-4" aria-hidden="true" />}
      items={[
        { label: 'View Details', icon: Eye, to: `/admin/requirements/${q.id}` },
        { label: 'Match Farmers', icon: CheckCircle2, to: `/admin/requirements/${q.id}?tab=match` },
        { label: 'Edit', icon: Pencil, to: `/admin/requirements/${q.id}/edit` },
        q.status !== 'closed' ? { label: 'Close Requirement', icon: Lock, onClick: () => setRequirementStatus([q.id], 'closed') } : { label: 'Reopen', icon: RefreshCw, onClick: () => setRequirementStatus([q.id], 'open') },
        { divider: true },
        { label: 'Delete', icon: Trash2, danger: true, onClick: () => deleteRequirement(q) },
      ]}
    />
  )
}

export default function RequirementsList() {
  const db = useDb()
  const people = new Map(db.users.map((u) => [u.id, u]))
  const rows = [...db.requirements].reverse()
  const count = (s) => db.requirements.filter((q) => q.status === s).length
  const [{ today, in7 }] = useState(() => ({ today: new Date().toISOString().slice(0, 10), in7: new Date(Date.now() + 7 * DAY).toISOString().slice(0, 10) }))

  return (
    <ListPage
      title="Buyer Requirements"
      subtitle="View and manage all crop purchase requirements from buyers."
      crumbs={[['Dashboard', '/admin'], ['Buyer Requirements']]}
      addTo="/admin/requirements/new"
      addLabel="Add Requirement"
      noun="requirements"
      exportName="buyer-requirements"
      rows={rows}
      dateField="createdAt"
      stats={
        <StatGrid className="sm:grid-cols-2 lg:grid-cols-5">
          <StatCard label="Total Requirements" value={fmt(db.requirements.length)} icon={ShoppingBasket} />
          <StatCard label="Open" value={fmt(count('open'))} icon={Clock} tone="amber" to="/admin/requirements?status=open" />
          <StatCard label="Matched" value={fmt(count('matched'))} icon={CheckCircle2} tone="teal" to="/admin/requirements?status=matched" />
          <StatCard label="In Progress" value={fmt(count('in_progress'))} icon={RefreshCw} tone="blue" to="/admin/requirements?status=in_progress" />
          <StatCard label="Closed" value={fmt(count('closed'))} icon={Lock} tone="violet" to="/admin/requirements?status=closed" />
        </StatGrid>
      }
      searchPlaceholder="Search by crop, buyer, company, ID…"
      searchText={(q) => `${q.id} ${cropName(q.crop)} ${q.variety} ${people.get(q.buyerId)?.name ?? ''} ${people.get(q.buyerId)?.company ?? ''} ${q.district}`}
      filters={[
        { key: 'crop', label: 'Crop', options: crops.map((c) => [c.id, c.name]), quick: true },
        { key: 'district', label: 'District', options: districtNames, quick: true },
        { key: 'status', label: 'Status', options: statuses, quick: true },
        { key: 'category', label: 'Crop Category', options: cropCategories },
        { key: 'grade', label: 'Quality', options: grades },
        { key: 'qty', label: 'Quantity', options: [['0-20', 'Up to 20'], ['20-50', '20 – 50'], ['50-100000', 'Above 50']], match: (q, v) => { const [a, b] = v.split('-').map(Number); return q.quantity > a && q.quantity <= b } },
        { key: 'due', label: 'Required By', options: [['overdue', 'Date passed'], ['week', 'Within 7 days'], ['later', 'Later']], match: (q, v) => (v === 'overdue' ? q.requiredBy < today : v === 'week' ? q.requiredBy >= today && q.requiredBy <= in7 : q.requiredBy > in7) },
        { key: 'plan', label: 'Buyer Plan', options: db.plans.map((p) => [p.id, p.name]), match: (q, v) => people.get(q.buyerId)?.planId === v },
        { key: 'type', label: 'Purchase Type', options: ['One Time', 'Recurring'], match: (q, v) => q.purchaseType === v },
      ]}
      checks={[
        { key: 'priority', label: 'High priority only', match: (q) => q.priority },
        { key: 'responses', label: 'With farmer responses', match: (q) => q.responses.length > 0 },
        { key: 'unmatched', label: 'Unmatched only', match: (q) => q.status === 'open' },
      ]}
      bulkActions={[
        { label: 'Close', icon: Lock, onClick: (ids) => setRequirementStatus(ids, 'closed') },
        { label: 'Reopen', icon: RefreshCw, onClick: (ids) => setRequirementStatus(ids, 'open') },
      ]}
      columns={[
        { key: 'buyer', label: 'Buyer / Company', render: (q) => <PersonCell user={people.get(q.buyerId)} sub={people.get(q.buyerId)?.company} />, csv: (q) => people.get(q.buyerId)?.company },
        {
          key: 'crop', label: 'Crop', sort: (q) => cropName(q.crop), csv: (q) => cropName(q.crop),
          render: (q) => (
            <span className="flex items-center gap-2">
              <CropCell crop={q.crop} sub={q.variety} to={`/admin/requirements/${q.id}`} />
              {q.priority && <Star className="size-3.5 fill-amber-400 text-amber-400" role="img" aria-label="High priority" />}
            </span>
          ),
        },
        { key: 'qty', label: 'Quantity', render: (q) => `${fmt(q.quantity)} ${q.unit}`, sort: (q) => q.quantity, align: 'right', csv: (q) => `${q.quantity} ${q.unit}` },
        { key: 'price', label: 'Expected Price', render: (q) => `${inr(q.price)}/${q.unit}`, sort: (q) => q.price, align: 'right', csv: (q) => q.price },
        {
          key: 'by', label: 'Required By', sort: (q) => q.requiredBy, csv: (q) => q.requiredBy,
          render: (q) => (
            <span className="flex items-center gap-1.5">
              {date(q.requiredBy)}
              {q.status !== 'closed' && q.requiredBy < today && (
                <Pill tone="red">
                  <Timer className="size-3" aria-hidden="true" /> Overdue
                </Pill>
              )}
            </span>
          ),
        },
        { key: 'status', label: 'Status', render: (q) => <StatusBadge status={q.status} />, sort: (q) => q.status },
        { key: 'responses', label: 'Responses', render: (q) => fmt(q.responses.length), sort: (q) => q.responses.length, align: 'right', csv: (q) => q.responses.length },
        { key: 'actions', label: 'Actions', render: rowMenu, csv: false },
      ]}
    />
  )
}
