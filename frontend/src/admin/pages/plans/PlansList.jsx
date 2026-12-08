import { Check, Copy, Crown, IndianRupee, LayoutGrid, List, MoreHorizontal, Pencil, Power, Trash2, Users, WalletCards } from 'lucide-react'
import { Link } from 'react-router'
import { deletePlan, duplicatePlan, durationLabel, planAudience as audience, setPlanStatus } from '../../lib/planActions.js'
import { useDb } from '../../lib/db.js'
import { subscriptionStatus } from '../../lib/derive.js'
import { fmt, inr, inrShort } from '../../lib/format.js'
import { revenueOf } from '../../lib/metrics.js'
import { useParam } from '../../lib/useParam.js'
import { Card, LinkButton, PageHeader } from '../../ui/basics.jsx'
import { Pill, StatusBadge } from '../../ui/Badge.jsx'
import { DataTable } from '../../ui/DataTable.jsx'
import { Menu } from '../../ui/Overlay.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'


function planMenu(plan, subs) {
  return (
    <Menu
      label={`Actions for ${plan.name}`}
      trigger={<MoreHorizontal className="size-4" aria-hidden="true" />}
      items={[
        { label: 'Edit Plan', icon: Pencil, to: `/admin/plans/${plan.id}/edit` },
        { label: 'View Subscribers', icon: Users, to: `/admin/subscriptions?plan=${plan.id}` },
        { label: 'Duplicate', icon: Copy, onClick: () => duplicatePlan(plan) },
        { label: plan.status === 'active' ? 'Deactivate' : 'Activate', icon: Power, onClick: () => setPlanStatus(plan, plan.status === 'active' ? 'inactive' : 'active') },
        !subs && { label: 'Delete', icon: Trash2, danger: true, onClick: () => deletePlan(plan) },
      ]}
    />
  )
}

// Manage Plans (PS01): every plan as a card or a table row.
export default function PlansList() {
  const db = useDb()
  const [view, setView] = useParam('view', 'cards')
  const subsBy = new Map()
  const activeBy = new Map()
  for (const s of db.subscriptions) {
    subsBy.set(s.planId, (subsBy.get(s.planId) ?? 0) + 1)
    if (['active', 'expiring'].includes(subscriptionStatus(s))) activeBy.set(s.planId, (activeBy.get(s.planId) ?? 0) + 1)
  }
  const revenueBy = (id) => revenueOf(db.transactions.filter((t) => t.planId === id))
  const activeSubs = [...activeBy.values()].reduce((a, b) => a + b, 0)
  const totalRevenue = revenueOf(db.transactions)

  return (
    <div>
      <PageHeader
        title="Manage Plans"
        subtitle="Create and manage subscription plans for farmers and buyers."
        crumbs={[['Dashboard', '/admin'], ['Plans & Subscriptions', '/admin/subscriptions'], ['Plans']]}
        actions={
          <>
            <div className="flex rounded-lg border border-gray-300 bg-white p-0.5" role="group" aria-label="View">
              {[
                ['cards', LayoutGrid, 'Card view'],
                ['table', List, 'Table view'],
              ].map(([id, Icon, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-label={label}
                  aria-pressed={view === id}
                  onClick={() => setView(id === 'cards' ? '' : id)}
                  className={`grid size-9 place-items-center rounded-md ${view === id ? 'bg-green-700 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
                >
                  <Icon className="size-4" aria-hidden="true" />
                </button>
              ))}
            </div>
            <LinkButton to="/admin/plans/new" icon={WalletCards}>
              Add New Plan
            </LinkButton>
          </>
        }
      />

      <StatGrid className="mb-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Plans" value={fmt(db.plans.length)} icon={WalletCards} hint={`${db.plans.filter((p) => p.status === 'active').length} active`} />
        <StatCard label="Active Subscribers" value={fmt(activeSubs)} icon={Users} tone="blue" to="/admin/subscriptions?tab=active" />
        <StatCard label="Most Popular" value={db.plans.find((p) => p.popular)?.name ?? '—'} icon={Crown} tone="amber" />
        <StatCard label="Subscription Revenue" value={inrShort(totalRevenue)} icon={IndianRupee} tone="violet" to="/admin/subscriptions/revenue" hint="all time" />
      </StatGrid>

      {view === 'table' ? (
        <Card bodyClass="pt-1">
          <DataTable
            noun="plans"
            rows={db.plans}
            columns={[
              { key: 'name', label: 'Plan Name', render: (p) => <Link className="font-semibold text-gray-900 hover:text-green-700 hover:underline" to={`/admin/plans/${p.id}/edit`}>{p.name}</Link>, sort: (p) => p.name },
              { key: 'type', label: 'User Type', render: (p) => audience[p.userType], sort: (p) => p.userType },
              { key: 'price', label: 'Price', render: (p) => (p.price ? inr(p.price) : 'Free'), sort: (p) => p.price, align: 'right' },
              { key: 'months', label: 'Duration', render: (p) => durationLabel(p.months), sort: (p) => p.months },
              { key: 'subs', label: 'Active Users', render: (p) => fmt(activeBy.get(p.id) ?? 0), sort: (p) => activeBy.get(p.id) ?? 0, align: 'right' },
              { key: 'rev', label: 'Revenue', render: (p) => inr(revenueBy(p.id)), sort: (p) => revenueBy(p.id), align: 'right' },
              { key: 'status', label: 'Status', render: (p) => <StatusBadge status={p.status} />, sort: (p) => p.status },
              { key: 'actions', label: 'Actions', render: (p) => planMenu(p, subsBy.get(p.id)), csv: false },
            ]}
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {db.plans.map((p) => (
            <article key={p.id} className={`relative flex flex-col rounded-2xl border bg-white p-5 shadow-sm ${p.popular ? 'border-green-600 ring-1 ring-green-600' : 'border-gray-200'} ${p.status === 'active' ? '' : 'opacity-75'}`}>
              {p.popular && <span className="absolute -top-3 left-5 rounded-full bg-green-700 px-3 py-0.5 text-xs font-semibold text-white">Most Popular</span>}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-gray-900">{p.name}</h2>
                  <p className="text-sm text-gray-500">For {audience[p.userType]}</p>
                </div>
                {planMenu(p, subsBy.get(p.id))}
              </div>
              <p className="mt-3">
                <span className="text-3xl font-bold text-gray-900">{p.price ? inr(p.price) : 'Free'}</span>
                <span className="text-sm text-gray-500"> / {durationLabel(p.months)}</span>
              </p>
              {p.discount > 0 && <Pill tone="amber">{p.discount}% off</Pill>}
              <ul className="mt-4 flex-1 space-y-2 text-sm text-gray-700">
                {p.benefits.map((b) => (
                  <li key={b} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-green-700" aria-hidden="true" />
                    {b}
                  </li>
                ))}
              </ul>
              <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-gray-100 pt-4 text-sm">
                <div>
                  <dt className="text-xs text-gray-500">Active users</dt>
                  <dd className="font-semibold text-gray-900">{fmt(activeBy.get(p.id) ?? 0)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-gray-500">Revenue</dt>
                  <dd className="font-semibold text-gray-900">{inrShort(revenueBy(p.id))}</dd>
                </div>
              </dl>
              <div className="mt-4 flex items-center justify-between gap-2">
                <StatusBadge status={p.status} />
                <span className="flex gap-2">
                  <LinkButton size="sm" variant="outline" icon={Pencil} to={`/admin/plans/${p.id}/edit`}>
                    Edit
                  </LinkButton>
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
