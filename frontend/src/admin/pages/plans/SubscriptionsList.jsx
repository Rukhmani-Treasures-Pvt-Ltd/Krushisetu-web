import { useState } from 'react'
import { Bell, CalendarClock, CheckCircle2, Eye, MoreHorizontal, RefreshCw, Repeat, WalletCards, XCircle } from 'lucide-react'
import { cancelSubscription } from '../../lib/billing.js'
import { confirmAction } from '../../lib/confirm.js'
import { getDb, updateMany, useDb } from '../../lib/db.js'
import { daysLeft, subscriptionStatus } from '../../lib/derive.js'
import { date, fmt, inr } from '../../lib/format.js'
import { toast } from '../../lib/toast.js'
import { Pill, StatusBadge } from '../../ui/Badge.jsx'
import { IdLink, PersonCell } from '../../ui/cells.jsx'
import { ListPage } from '../../ui/ListPage.jsx'
import { Menu } from '../../ui/Overlay.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'
import { PlanDialog } from './PlanDialog.jsx'

async function cancelSub(sub) {
  const ok = await confirmAction({ title: `Cancel ${sub.id}?`, text: 'The user moves to the Free Plan if they have no other active plan. No refund is made automatically.', danger: true, confirmLabel: 'Cancel Subscription' })
  if (ok !== false) cancelSubscription(sub)
}

function remind(ids) {
  const subs = getDb().subscriptions.filter((s) => ids.includes(s.id))
  updateMany('subscriptions', ids, { remindedAt: new Date().toISOString() })
  toast(`Renewal reminder sent to ${subs.length} user${subs.length === 1 ? '' : 's'}`)
}

// Subscriptions (PS03) and the expiring queue (PS04, ?tab=expiring&days=7).
export default function SubscriptionsList() {
  const db = useDb()
  const [dialog, setDialog] = useState(null)
  const people = new Map(db.users.map((u) => [u.id, u]))
  const plans = new Map(db.plans.map((p) => [p.id, p]))
  const rows = [...db.subscriptions].reverse()
  const state = (s) => subscriptionStatus(s)
  const count = (s) => db.subscriptions.filter((x) => state(x) === s).length
  const userOf = (s) => people.get(s.userId)

  const columns = [
    { key: 'id', label: 'Subscription ID', render: (s) => <IdLink to={`/admin/subscriptions/${s.id}`}>{s.id}</IdLink>, sort: (s) => s.id },
    { key: 'user', label: 'User', render: (s) => <PersonCell user={userOf(s)} sub={userOf(s)?.id} />, csv: (s) => userOf(s)?.name },
    { key: 'type', label: 'User Type', render: (s) => <Pill tone={userOf(s)?.role === 'buyer' ? 'blue' : 'green'}>{userOf(s)?.role === 'buyer' ? 'Buyer' : 'Farmer'}</Pill>, csv: (s) => userOf(s)?.role },
    { key: 'plan', label: 'Plan', render: (s) => plans.get(s.planId)?.name ?? s.planId, sort: (s) => s.planId, csv: (s) => plans.get(s.planId)?.name },
    { key: 'start', label: 'Start Date', render: (s) => date(s.start), sort: (s) => s.start, csv: (s) => date(s.start) },
    { key: 'end', label: 'End Date', render: (s) => date(s.end), sort: (s) => s.end, csv: (s) => date(s.end) },
    {
      key: 'left', label: 'Days Left', align: 'right', sort: (s) => (['active', 'expiring'].includes(state(s)) ? daysLeft(s) : -1),
      render: (s) => (['active', 'expiring'].includes(state(s)) ? <span className={daysLeft(s) <= 7 ? 'font-semibold text-red-600' : ''}>{daysLeft(s)}</span> : '—'),
      csv: (s) => (['active', 'expiring'].includes(state(s)) ? daysLeft(s) : ''),
    },
    { key: 'amount', label: 'Amount', render: (s) => inr(s.amount), sort: (s) => s.amount, align: 'right' },
    { key: 'auto', label: 'Auto Renew', render: (s) => (s.autoRenew ? 'On' : 'Off'), csv: (s) => (s.autoRenew ? 'On' : 'Off') },
    { key: 'status', label: 'Status', render: (s) => <StatusBadge status={state(s)} />, sort: state, csv: state },
    {
      key: 'actions', label: 'Actions', csv: false,
      render: (s) => (
        <Menu
          label={`Actions for ${s.id}`}
          trigger={<MoreHorizontal className="size-4" aria-hidden="true" />}
          items={[
            { label: 'View Details', icon: Eye, to: `/admin/subscriptions/${s.id}` },
            userOf(s) && ['active', 'expiring', 'expired'].includes(state(s)) && { label: 'Renew', icon: RefreshCw, onClick: () => setDialog({ sub: s, renew: true }) },
            userOf(s) && { label: 'Change Plan', icon: Repeat, onClick: () => setDialog({ sub: s }) },
            ['active', 'expiring'].includes(state(s)) && { label: 'Send Reminder', icon: Bell, onClick: () => remind([s.id]) },
            ['active', 'expiring'].includes(state(s)) && { label: 'Cancel Subscription', icon: XCircle, danger: true, onClick: () => cancelSub(s) },
          ]}
        />
      ),
    },
  ]

  return (
    <>
      <ListPage
        title="Subscriptions"
        subtitle="All farmer and buyer subscriptions."
        crumbs={[['Dashboard', '/admin'], ['Plans & Subscriptions', '/admin/plans'], ['Subscriptions']]}
        noun="subscriptions"
        exportName="subscriptions"
        rows={rows}
        dateField="start"
        tabVariant="underline"
        tabs={[
          { id: 'all', label: 'All' },
          { id: 'active', label: 'Active', match: (s) => state(s) === 'active' },
          { id: 'expiring', label: 'Expiring Soon', match: (s) => state(s) === 'expiring' },
          { id: 'expired', label: 'Expired', match: (s) => state(s) === 'expired' },
          { id: 'cancelled', label: 'Cancelled', match: (s) => state(s) === 'cancelled' },
        ]}
        stats={
          <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Active" value={fmt(count('active') + count('expiring'))} icon={CheckCircle2} tone="green" to="/admin/subscriptions?tab=active" />
            <StatCard label="Expiring in 30 days" value={fmt(count('expiring'))} icon={CalendarClock} tone="amber" to="/admin/subscriptions?tab=expiring" />
            <StatCard label="Expired" value={fmt(count('expired'))} icon={WalletCards} tone="blue" to="/admin/subscriptions?tab=expired" />
            <StatCard label="Cancelled" value={fmt(count('cancelled'))} icon={XCircle} tone="red" to="/admin/subscriptions?tab=cancelled" />
          </StatGrid>
        }
        searchPlaceholder="Search by user, mobile, subscription ID…"
        searchText={(s) => `${s.id} ${userOf(s)?.name ?? ''} ${userOf(s)?.phone ?? ''} ${userOf(s)?.id ?? ''} ${userOf(s)?.company ?? ''}`}
        filters={[
          { key: 'plan', label: 'Plan', options: db.plans.map((p) => [p.id, p.name]), quick: true, match: (s, v) => s.planId === v },
          { key: 'role', label: 'User Type', options: [['farmer', 'Farmer'], ['buyer', 'Buyer']], quick: true, match: (s, v) => userOf(s)?.role === v },
          { key: 'days', label: 'Expires within', options: [['7', '7 days'], ['15', '15 days'], ['30', '30 days']], quick: true, match: (s, v) => ['active', 'expiring'].includes(state(s)) && daysLeft(s) <= Number(v) },
          { key: 'auto', label: 'Auto Renew', options: [['on', 'On'], ['off', 'Off']], match: (s, v) => s.autoRenew === (v === 'on') },
          { key: 'renewal', label: 'Purchase', options: [['new', 'First purchase'], ['renewal', 'Renewal']], match: (s, v) => Boolean(s.renewedFrom) === (v === 'renewal') },
        ]}
        bulkActions={[{ label: 'Send Renewal Reminder', icon: Bell, onClick: remind }]}
        columns={columns}
      />
      {dialog && userOf(dialog.sub) && <PlanDialog open onClose={() => setDialog(null)} user={userOf(dialog.sub)} renew={dialog.renew ? dialog.sub : undefined} />}
    </>
  )
}
