import { CheckCircle2, Clock, EyeOff, Eye, Lock, MoreHorizontal, ShoppingBasket } from 'lucide-react'
import { date, fmt, inr } from '../../lib/format.js'
import {
  categoryLabel, categoryOptions, changeRequirementStatus, requirementChoices, requirementPath, requirementStatusLabels, unitLabel,
} from '../../lib/live.js'
import { useRows } from '../../lib/server.js'
import { StatusBadge } from '../../ui/Badge.jsx'
import { MoreNote, RequirementCell, UserCell } from '../../ui/Live.jsx'
import { ListPage } from '../../ui/ListPage.jsx'
import { Menu } from '../../ui/Overlay.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'
import { tableEmpty } from '../../ui/tableEmpty.jsx'

function rowMenu(requirement) {
  return (
    <Menu
      label={`Actions for requirement ${requirement.id}`}
      trigger={<MoreHorizontal className="size-4" aria-hidden="true" />}
      items={[
        { label: 'View Details', icon: Eye, to: requirementPath(requirement) },
        { divider: true },
        ...requirementChoices(requirement).map((choice) => ({ ...choice, onClick: () => changeRequirementStatus([requirement], choice.status) })),
      ]}
    />
  )
}

export default function RequirementsList() {
  const result = useRows('/admin/requirements/')
  const { rows } = result
  const byId = new Map(rows.map((r) => [r.id, r]))
  const pick = (ids) => ids.map((id) => byId.get(id)).filter(Boolean)
  const count = (status) => rows.filter((r) => r.status === status).length
  const districts = [...new Set(rows.map((r) => r.district).filter(Boolean))].sort()

  const columns = [
    { key: 'requirement', label: 'Requirement', render: (r) => <RequirementCell requirement={r} />, sort: (r) => r.title.toLowerCase(), csv: (r) => r.title },
    { key: 'qty', label: 'Quantity', align: 'right', render: (r) => `${fmt(r.quantity)} ${unitLabel(r.unit)}`, sort: (r) => r.quantity, csv: (r) => `${r.quantity} ${unitLabel(r.unit)}` },
    {
      key: 'price', label: 'Expected Price', align: 'right', sort: (r) => r.price ?? -1, csv: (r) => r.price ?? '',
      render: (r) => (r.price == null ? <span className="text-gray-500">Open</span> : `${inr(r.price)}/${unitLabel(r.unit)}`),
    },
    { key: 'buyer', label: 'Buyer', render: (r) => <UserCell user={r.buyer} />, sort: (r) => r.buyer?.name ?? '', csv: (r) => r.buyer?.name },
    { key: 'district', label: 'District', render: (r) => r.district || '—', sort: (r) => r.district },
    { key: 'neededBy', label: 'Needed By', render: (r) => date(r.neededBy), sort: (r) => r.neededBy, csv: (r) => r.neededBy },
    {
      key: 'status', label: 'Status', sort: (r) => r.status, csv: (r) => requirementStatusLabels[r.status],
      render: (r) => <StatusBadge status={r.status} label={requirementStatusLabels[r.status]} />,
    },
    { key: 'offers', label: 'Offers', align: 'right', render: (r) => fmt(r.offers), sort: (r) => r.offers },
    { key: 'contacts', label: 'Contacts', align: 'right', render: (r) => fmt(r.contacts), sort: (r) => r.contacts },
    { key: 'createdAt', label: 'Posted', render: (r) => date(r.createdAt), sort: (r) => r.createdAt, csv: (r) => date(r.createdAt) },
    { key: 'actions', label: 'Actions', render: rowMenu, csv: false },
  ]

  return (
    <ListPage
      title="Buyer Requirements"
      subtitle="Buyers post what they need and farmers send offers. Requirements go live at once; hide any that break the rules."
      crumbs={[['Dashboard', '/admin'], ['Buyer Requirements']]}
      noun="requirements"
      exportName="buyer-requirements"
      rows={rows}
      dateField="createdAt"
      initialSort={{ key: 'createdAt', dir: 'desc' }}
      empty={tableEmpty(result, 'requirements')}
      before={<MoreNote more={result.more} />}
      tabs={[
        { id: 'all', label: 'All' },
        { id: 'open', label: 'Open', match: (r) => r.status === 'open' },
        { id: 'expired', label: 'Expired', match: (r) => r.status === 'expired' },
        { id: 'closed', label: 'Closed', match: (r) => r.status === 'closed' },
        { id: 'hidden', label: 'Hidden', match: (r) => r.status === 'hidden' },
      ]}
      stats={
        <StatGrid className="sm:grid-cols-2 lg:grid-cols-5">
          <StatCard label="All Requirements" value={fmt(rows.length)} icon={ShoppingBasket} />
          <StatCard label="Open" value={fmt(count('open'))} icon={CheckCircle2} tone="teal" to="?tab=open" />
          <StatCard label="Expired" value={fmt(count('expired'))} icon={Clock} tone="amber" to="?tab=expired" hint="needed-by date passed" />
          <StatCard label="Closed" value={fmt(count('closed'))} icon={Lock} tone="blue" to="?tab=closed" />
          <StatCard label="Hidden" value={fmt(count('hidden'))} icon={EyeOff} tone="violet" to="?tab=hidden" />
        </StatGrid>
      }
      searchPlaceholder="Search crop, variety, buyer, district, requirement number…"
      searchText={(r) => `${r.id} #${r.id} ${r.title} ${r.variety} ${categoryLabel(r.category)} ${r.buyer?.name ?? ''} ${r.buyer?.phone ?? ''} ${r.district} ${r.state}`}
      filters={[
        { key: 'category', label: 'Crop', options: categoryOptions, quick: true },
        { key: 'district', label: 'District', options: districts, quick: true },
      ]}
      checks={[
        { key: 'offered', label: 'Has offers', match: (r) => r.offers > 0 },
        { key: 'nooffers', label: 'No offers yet', match: (r) => r.offers === 0 },
        { key: 'contacted', label: 'Has contacts', match: (r) => r.contacts > 0 },
      ]}
      bulkActions={[
        { label: 'Reopen', icon: CheckCircle2, variant: 'outline', onClick: (ids) => changeRequirementStatus(pick(ids), 'open') },
        { label: 'Close', icon: Lock, onClick: (ids) => changeRequirementStatus(pick(ids), 'closed') },
        { label: 'Hide', icon: EyeOff, variant: 'danger-outline', onClick: (ids) => changeRequirementStatus(pick(ids), 'hidden') },
      ]}
      columns={columns}
    />
  )
}
