import { useState } from 'react'
import { Bell, Check, RefreshCw, Repeat, XCircle } from 'lucide-react'
import { Link, Navigate, useParams } from 'react-router'
import { cancelSubscription } from '../../lib/billing.js'
import { confirmAction } from '../../lib/confirm.js'
import { updateRecord, useDb } from '../../lib/db.js'
import { daysLeft, personLink, subscriptionStatus } from '../../lib/derive.js'
import { date, dateTime, inr } from '../../lib/format.js'
import { durationLabel } from '../../lib/planActions.js'
import { toast } from '../../lib/toast.js'
import { Avatar, Button, Card, InfoList, LinkButton, PageHeader } from '../../ui/basics.jsx'
import { StatusBadge } from '../../ui/Badge.jsx'
import { IdLink } from '../../ui/cells.jsx'
import { DataTable } from '../../ui/DataTable.jsx'
import { Toggle } from '../../ui/Form.jsx'
import { PlanDialog } from './PlanDialog.jsx'

// One subscription with its payments and renewal chain.
export default function SubscriptionDetail() {
  const { id } = useParams()
  const db = useDb()
  const [dialog, setDialog] = useState(null)
  const [now] = useState(() => Date.now())
  const sub = db.subscriptions.find((s) => s.id === id)
  if (!sub) return <Navigate to="/admin/subscriptions" replace />

  const user = db.users.find((u) => u.id === sub.userId)
  const plan = db.plans.find((p) => p.id === sub.planId)
  const state = subscriptionStatus(sub)
  const live = ['active', 'expiring'].includes(state)
  const total = new Date(sub.end) - new Date(sub.start)
  const used = Math.min(100, Math.max(0, Math.round(((now - new Date(sub.start)) / total) * 100)))
  const history = db.subscriptions.filter((s) => s.userId === sub.userId).sort((a, b) => b.start.localeCompare(a.start))
  const payments = db.transactions.filter((t) => t.userId === sub.userId && (t.subscriptionId === sub.id || !t.subscriptionId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  return (
    <div>
      <PageHeader
        title="Subscription Details"
        crumbs={[['Dashboard', '/admin'], ['Subscriptions', '/admin/subscriptions'], [sub.id]]}
        actions={
          user && (
            <>
              {live && (
                <Button
                  variant="secondary"
                  icon={Bell}
                  onClick={() => {
                    updateRecord('subscriptions', sub.id, { remindedAt: new Date().toISOString() })
                    toast(`Renewal reminder sent to ${user.name}`)
                  }}
                >
                  Send Reminder
                </Button>
              )}
              <Button variant="outline" icon={Repeat} onClick={() => setDialog('change')}>
                Change Plan
              </Button>
              {state !== 'cancelled' && (
                <Button icon={RefreshCw} onClick={() => setDialog('renew')}>
                  Renew
                </Button>
              )}
              {live && (
                <Button
                  variant="danger-outline"
                  icon={XCircle}
                  onClick={async () => {
                    const ok = await confirmAction({ title: `Cancel ${sub.id}?`, text: `${user.name} moves to the Free Plan if they have no other active plan.`, danger: true, confirmLabel: 'Cancel Subscription' })
                    if (ok !== false) cancelSubscription(sub)
                  }}
                >
                  Cancel
                </Button>
              )}
            </>
          )
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Plan" className="lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-2xl font-bold text-gray-900">{plan?.name ?? sub.planId}</p>
              <p className="text-sm text-gray-500">
                {durationLabel(plan?.months ?? 0)} · {inr(sub.amount)} paid
              </p>
            </div>
            <StatusBadge status={state} />
          </div>
          <div className="mt-5">
            <div className="mb-1 flex justify-between text-sm">
              <span className="text-gray-600">
                {date(sub.start)} → {date(sub.end)}
              </span>
              <span className="font-semibold text-gray-900">{live ? `${daysLeft(sub)} days left` : state === 'cancelled' ? 'Cancelled' : 'Ended'}</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-label="Plan period used" aria-valuenow={used} aria-valuemin={0} aria-valuemax={100}>
              <div className={`h-full rounded-full ${!live ? 'bg-gray-300' : state === 'expiring' ? 'bg-amber-500' : 'bg-green-600'}`} style={{ width: `${live ? used : 100}%` }} />
            </div>
          </div>
          <div className="mt-5 grid gap-6 sm:grid-cols-2">
            <InfoList
              items={[
                ['Subscription ID', sub.id],
                ['Start Date', date(sub.start)],
                ['End Date', date(sub.end)],
                ['Renewed From', sub.renewedFrom ? <IdLink key="r" to={`/admin/subscriptions/${sub.renewedFrom}`}>{sub.renewedFrom}</IdLink> : 'First purchase'],
                ['Last Reminder', sub.remindedAt ? dateTime(sub.remindedAt) : '—'],
              ]}
            />
            <div>
              <p className="mb-2 text-sm font-semibold text-gray-900">Plan Benefits</p>
              <ul className="space-y-1.5 text-sm text-gray-700">
                {(plan?.benefits ?? []).map((b) => (
                  <li key={b} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-green-700" aria-hidden="true" />
                    {b}
                  </li>
                ))}
              </ul>
              <div className="mt-4">
                <Toggle
                  label="Auto Renew"
                  description="Charge the saved payment method on the end date"
                  checked={sub.autoRenew}
                  disabled={!live}
                  onChange={(on) => {
                    updateRecord('subscriptions', sub.id, { autoRenew: on })
                    toast(`Auto renew ${on ? 'on' : 'off'}`)
                  }}
                />
              </div>
            </div>
          </div>
        </Card>

        <Card title="Subscriber" action={user && <LinkButton size="sm" variant="outline" to={personLink(user)}>Open Profile</LinkButton>}>
          {user ? (
            <>
              <div className="mb-4 flex items-center gap-3">
                <Avatar name={user.name} photo={user.photo} size="size-12 text-sm" />
                <div>
                  <Link to={personLink(user)} className="font-semibold text-gray-900 hover:text-green-700 hover:underline">
                    {user.name}
                  </Link>
                  <p className="text-sm text-gray-500">{user.company ?? `${user.district}, Maharashtra`}</p>
                </div>
              </div>
              <InfoList
                items={[
                  ['User ID', user.id],
                  ['User Type', user.role === 'buyer' ? 'Buyer' : 'Farmer'],
                  ['Mobile', `+91 ${user.phone}`],
                  ['District', user.district],
                  ['Current Plan', db.plans.find((p) => p.id === user.planId)?.name ?? 'Free Plan'],
                ]}
              />
            </>
          ) : (
            <p className="text-sm text-gray-500">This user account was deleted.</p>
          )}
        </Card>

        <Card title="Payments" className="lg:col-span-2" bodyClass="pt-1">
          <DataTable
            noun="payments"
            rows={payments}
            pageSizes={[5, 10]}
            columns={[
              { key: 'id', label: 'Transaction ID', render: (t) => <IdLink to={`/admin/transactions/${t.id}`}>{t.id}</IdLink> },
              { key: 'date', label: 'Date', render: (t) => dateTime(t.createdAt) },
              { key: 'method', label: 'Method', render: (t) => t.method },
              { key: 'amount', label: 'Amount', render: (t) => inr(t.amount), align: 'right' },
              { key: 'status', label: 'Status', render: (t) => <StatusBadge status={t.status} /> },
            ]}
          />
        </Card>

        <Card title="Subscription History" bodyClass="p-0">
          <ol className="divide-y divide-gray-100">
            {history.map((s) => (
              <li key={s.id} className={`flex items-center justify-between gap-3 px-5 py-3 ${s.id === sub.id ? 'bg-green-50' : ''}`}>
                <div className="min-w-0">
                  <Link to={`/admin/subscriptions/${s.id}`} className="text-sm font-semibold text-gray-900 hover:text-green-700 hover:underline" aria-current={s.id === sub.id ? 'page' : undefined}>
                    {db.plans.find((p) => p.id === s.planId)?.name ?? s.planId}
                  </Link>
                  <p className="text-xs text-gray-500">
                    {date(s.start)} – {date(s.end)}
                  </p>
                </div>
                <StatusBadge status={subscriptionStatus(s)} />
              </li>
            ))}
          </ol>
        </Card>
      </div>

      {dialog && user && <PlanDialog open onClose={() => setDialog(null)} user={user} renew={dialog === 'renew' ? sub : undefined} />}
    </div>
  )
}
