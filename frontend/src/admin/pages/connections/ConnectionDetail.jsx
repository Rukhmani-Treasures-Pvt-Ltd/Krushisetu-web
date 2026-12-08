import { useState } from 'react'
import { ArrowLeftRight, CalendarPlus, Check, Lock, MessageCircle, MoreHorizontal, Phone, RefreshCw, X } from 'lucide-react'
import { Link, Navigate, useParams } from 'react-router'
import { addFollowUp, completeFollowUp, rejectRequests, setConnectionStatus } from '../../lib/connectionActions.js'
import { updateRecord, useDb } from '../../lib/db.js'
import { cropName, personLink } from '../../lib/derive.js'
import { date, dateTime, fmt, inr, inrShort } from '../../lib/format.js'
import { useAdmin } from '../../lib/session.js'
import { toast } from '../../lib/toast.js'
import { useParam } from '../../lib/useParam.js'
import { Avatar, Button, Card, Empty, InfoList, PageHeader } from '../../ui/basics.jsx'
import { Pill, StatusBadge } from '../../ui/Badge.jsx'
import { DataTable } from '../../ui/DataTable.jsx'
import { Field, Input, Select, Textarea } from '../../ui/Form.jsx'
import { Menu } from '../../ui/Overlay.jsx'
import { Tabs } from '../../ui/Tabs.jsx'
import { Timeline } from '../../ui/Timeline.jsx'

const stages = ['Initial Contact', 'Sample Shared', 'Price Negotiation', 'Quality Check', 'Pickup Planning', 'Payment', 'Deal Closed']

function Party({ user, label }) {
  if (!user) return <div className="flex-1 rounded-xl border border-gray-200 p-4 text-sm text-gray-500">Deleted account</div>
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3 rounded-xl border border-gray-200 p-4">
      <Avatar name={user.name} photo={user.photo} size="size-12 text-sm" />
      <div className="min-w-0 flex-1">
        <p className="text-xs text-gray-500">{label}</p>
        <Link to={personLink(user)} className="block truncate font-semibold text-gray-900 hover:text-green-700 hover:underline">
          {user.company ?? user.name} <span className="font-mono text-xs font-normal text-gray-500">({user.id})</span>
        </Link>
        <p className="truncate text-sm text-gray-500">
          {user.company ? `${user.name} · ` : ''}
          {user.district}, Maharashtra
        </p>
      </div>
      <a href={`tel:+91${user.phone}`} aria-label={`Call ${user.name}`} className="grid size-10 shrink-0 place-items-center rounded-full bg-green-50 text-green-700 hover:bg-green-100">
        <Phone className="size-4" aria-hidden="true" />
      </a>
    </div>
  )
}

// One connection (CN04) with its timeline (CN07) and follow-ups (CN05).
export default function ConnectionDetail() {
  const { id } = useParams()
  const db = useDb()
  const admin = useAdmin()
  const [tab, setTab] = useParam('tab', 'overview')
  const c = db.connections.find((x) => x.id === id)
  if (!c) return <Navigate to="/admin/connections" replace />

  const people = new Map(db.users.map((u) => [u.id, u]))
  const farmer = people.get(c.farmerId)
  const buyer = people.get(c.buyerId)
  const nextFollowUp = c.followUps.filter((f) => f.status === 'pending').sort((a, b) => a.at.localeCompare(b.at))[0]
  const open = ['connected', 'in_discussion', 'requested'].includes(c.status)

  const events = [
    { at: c.createdAt, kind: 'connection', title: c.status === 'requested' ? 'Connection requested' : 'Connection Created', text: `${c.initiatedBy === 'admin' ? `By ${admin.name}` : `By ${c.initiatedBy}`} · ${cropName(c.crop)} (${fmt(c.quantity)} ${c.unit})` },
    ...c.followUps.filter((f) => f.status === 'completed').map((f) => ({ at: f.at, kind: f.mode === 'Call' ? 'call' : 'message', title: `Follow-up ${f.mode}`, text: `${f.remarks} — ${f.by}` })),
    c.updatedAt !== c.createdAt && { at: c.updatedAt, kind: 'note', title: 'Status Updated', text: `Marked as ${c.status.replace('_', ' ')} · stage: ${c.stage}` },
  ]
    .filter(Boolean)
    .sort((a, b) => b.at.localeCompare(a.at))

  return (
    <div>
      <PageHeader
        title="Connection Details"
        crumbs={[['Dashboard', '/admin'], ['Connections', '/admin/connections'], [c.id]]}
        actions={
          <>
            <StatusBadge status={c.status} />
            <Button variant="secondary" icon={CalendarPlus} onClick={() => setTab('followups')}>
              Follow-up
            </Button>
            {c.status === 'requested' && (
              <Button variant="outline" icon={Check} onClick={() => setConnectionStatus([c.id], 'connected')}>
                Approve
              </Button>
            )}
            {open && (
              <Button variant="danger-outline" icon={X} onClick={() => rejectRequests([c.id])}>
                Close
              </Button>
            )}
            <Menu
              label="More actions"
              trigger={<MoreHorizontal className="size-4" aria-hidden="true" />}
              triggerClass="grid size-10 place-items-center rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              items={[
                c.status === 'connected' && { label: 'Move to Discussion', icon: MessageCircle, onClick: () => setConnectionStatus([c.id], 'in_discussion') },
                ['connected', 'in_discussion'].includes(c.status) && { label: 'Mark Deal Closed', icon: Lock, onClick: () => setConnectionStatus([c.id], 'closed', { stage: 'Deal Closed' }) },
                ['cancelled', 'closed', 'rejected'].includes(c.status) && { label: 'Reopen', icon: RefreshCw, onClick: () => setConnectionStatus([c.id], 'connected', { stage: 'Initial Contact' }) },
                { label: 'Call Farmer', icon: Phone, onClick: () => farmer && window.open(`tel:+91${farmer.phone}`) },
              ].filter(Boolean)}
            />
          </>
        }
      />

      <Card className="mb-4" bodyClass="space-y-5 p-5">
        <div className="flex flex-col items-stretch gap-3 lg:flex-row lg:items-center">
          <Party user={farmer} label="Farmer (Seller)" />
          <ArrowLeftRight className="mx-auto size-6 shrink-0 text-green-700" aria-hidden="true" />
          <Party user={buyer} label="Buyer" />
        </div>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          {[
            ['Crop', cropName(c.crop)],
            ['Quantity', `${fmt(c.quantity)} ${c.unit}`],
            ['Expected Price', `${inr(c.price)} / ${c.unit}`],
            ['Connected On', date(c.createdAt)],
            ['Last Update', date(c.updatedAt)],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-gray-500">{label}</dt>
              <dd className="text-sm font-semibold text-gray-900">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        label="Connection sections"
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'activity', label: 'Activity' },
          { id: 'followups', label: 'Follow-ups', count: c.followUps.length },
          { id: 'notes', label: 'Notes' },
        ]}
      />

      {tab === 'overview' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title="Deal Status">
            <StatusBadge status={c.status} />
            <Field label="Current Stage" className="mt-4">
              {({ id }) => (
                <Select
                  id={id}
                  options={stages}
                  value={stages.includes(c.stage) ? c.stage : stages[0]}
                  disabled={!open}
                  onChange={(e) => {
                    updateRecord('connections', c.id, { stage: e.target.value, updatedAt: new Date().toISOString(), status: e.target.value === 'Deal Closed' ? 'closed' : c.status === 'connected' ? 'in_discussion' : c.status })
                    toast(`Stage: ${e.target.value}`)
                  }}
                />
              )}
            </Field>
          </Card>
          <Card title="Next Follow-up">
            {nextFollowUp ? (
              <div className="space-y-2 text-sm">
                <p className="text-lg font-bold text-gray-900">{dateTime(nextFollowUp.at)}</p>
                <p className="text-gray-600">
                  {nextFollowUp.mode} · {nextFollowUp.by}
                </p>
                <p className="text-gray-600">{nextFollowUp.remarks}</p>
                <Button size="sm" variant="outline" icon={Check} onClick={() => completeFollowUp(c, nextFollowUp.id)}>
                  Mark Done
                </Button>
              </div>
            ) : (
              <Empty title="No follow-up scheduled" action={<Button size="sm" onClick={() => setTab('followups')}>Schedule</Button>} />
            )}
          </Card>
          <Card title="Value & Source">
            <InfoList
              items={[
                ['Estimated Value', inrShort(c.quantity * c.price)],
                ['Connection Type', <Pill key="t" tone="blue">{c.type}</Pill>],
                ['From Listing', c.listingId ? <Link key="l" className="text-green-700 hover:underline" to={`/admin/listings/${c.listingId}`}>{c.listingId}</Link> : '—'],
                ['From Requirement', c.requirementId ? <Link key="r" className="text-green-700 hover:underline" to={`/admin/requirements/${c.requirementId}`}>{c.requirementId}</Link> : '—'],
                ['Messages Exchanged', fmt(c.messages)],
              ]}
            />
          </Card>
        </div>
      )}

      {tab === 'activity' && (
        <Card title="Connection Activity Timeline">
          <Timeline events={events} />
        </Card>
      )}

      {tab === 'followups' && <FollowUps c={c} adminName={admin.name} />}

      {tab === 'notes' && <Notes c={c} />}
    </div>
  )
}

function FollowUps({ c, adminName }) {
  const [form, setForm] = useState({ at: '', mode: 'Call', remarks: '' })
  return (
    <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
      <Card title="Follow-up Management" bodyClass="pt-3">
        <DataTable
          noun="follow-ups"
          rows={[...c.followUps].reverse()}
          empty={<Empty title="No follow-ups yet" />}
          columns={[
            { key: 'at', label: 'Follow-up Date', render: (f) => dateTime(f.at) },
            { key: 'by', label: 'By', render: (f) => f.by },
            { key: 'mode', label: 'Mode', render: (f) => f.mode },
            { key: 'remarks', label: 'Remarks', render: (f) => <span className="whitespace-normal">{f.remarks}</span> },
            {
              key: 'status', label: 'Status',
              render: (f) =>
                f.status === 'pending' ? (
                  <Button size="sm" variant="outline" icon={Check} onClick={() => completeFollowUp(c, f.id)}>
                    Mark Done
                  </Button>
                ) : (
                  <StatusBadge status="completed" />
                ),
            },
          ]}
        />
      </Card>
      <Card title="Add Follow-up">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (!form.remarks.trim()) return toast('Add a remark', 'error')
            const at = form.at ? new Date(form.at).toISOString() : new Date().toISOString()
            addFollowUp(c, { at, by: adminName, mode: form.mode, remarks: form.remarks.trim(), status: form.at && new Date(form.at) > new Date() ? 'pending' : 'completed' })
            setForm({ at: '', mode: 'Call', remarks: '' })
          }}
        >
          <Field label="Date & time" hint="Leave empty to record a follow-up done now; a future time schedules one.">
            {({ id }) => <Input id={id} type="datetime-local" value={form.at} onChange={(e) => setForm({ ...form, at: e.target.value })} />}
          </Field>
          <Field label="Mode">{({ id }) => <Select id={id} options={['Call', 'WhatsApp', 'Visit', 'Email']} value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })} />}</Field>
          <Field label="Remarks" required>
            {({ id }) => <Textarea id={id} rows={3} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} placeholder="e.g. Discussed price & supply date" />}
          </Field>
          <Button type="submit" icon={CalendarPlus} className="w-full">
            Add Follow-up
          </Button>
        </form>
      </Card>
    </div>
  )
}

function Notes({ c }) {
  const [text, setText] = useState(c.remarks ?? '')
  return (
    <Card title="Notes" subtitle="Visible to staff only">
      <label htmlFor="conn-notes" className="sr-only">
        Notes
      </label>
      <Textarea id="conn-notes" rows={5} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="mt-3 flex justify-end">
        <Button
          onClick={() => {
            updateRecord('connections', c.id, { remarks: text.trim() })
            toast('Notes saved')
          }}
        >
          Save Notes
        </Button>
      </div>
    </Card>
  )
}
