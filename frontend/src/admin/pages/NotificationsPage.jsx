import { useState } from 'react'
import { Bell, CheckCheck, CreditCard, Mail, MailOpen, MessageSquare, Send, Smartphone, Sprout, Trash2, UserPlus } from 'lucide-react'
import { Link } from 'react-router'
import { setCollection, useDb } from '../lib/db.js'
import { dateTime, fmt } from '../lib/format.js'
import { districtNames } from '../lib/reference.js'
import { useAdmin } from '../lib/session.js'
import { toast } from '../lib/toast.js'
import { useParam } from '../lib/useParam.js'
import { Button, Card, Empty, PageHeader } from '../ui/basics.jsx'
import { Pill } from '../ui/Badge.jsx'
import { DataTable } from '../ui/DataTable.jsx'
import { Checkbox, Field, Input, Select, Textarea } from '../ui/Form.jsx'
import { Tabs } from '../ui/Tabs.jsx'

const kindIcon = { user: UserPlus, listing: Sprout, payment: CreditCard }
const channels = [['push', 'App Push', Smartphone], ['sms', 'SMS', MessageSquare], ['email', 'Email', Mail]]

function audienceSize(db, audience, district) {
  return db.users.filter((u) => u.status === 'active' && (audience === 'all' || u.role === audience) && (!district || u.district === district)).length
}

function Composer({ adminName }) {
  const db = useDb()
  const blank = { title: '', message: '', audience: 'all', district: '', channels: ['push'] }
  const [form, setForm] = useState(blank)
  const [errors, setErrors] = useState({})
  const reach = audienceSize(db, form.audience, form.district)

  function send(e) {
    e.preventDefault()
    const next = {}
    if (!form.title.trim()) next.title = 'Add a title'
    if (!form.message.trim()) next.message = 'Write a message'
    if (!form.channels.length) next.channels = 'Pick at least one channel'
    setErrors(next)
    if (Object.keys(next).length) return
    setCollection('broadcasts', (list = []) => [...list, { ...form, id: `BC${String(list.length + 1).padStart(3, '0')}`, reach, by: adminName, at: new Date().toISOString() }])
    toast(`Sent to ${fmt(reach)} users`)
    setForm(blank)
  }

  return (
    <form onSubmit={send} className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <Card title="Send Notification" subtitle="Reach farmers and buyers in the app, by SMS or by email">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Send To">
            {({ id }) => <Select id={id} options={[['all', 'All Users'], ['farmer', 'Farmers'], ['buyer', 'Buyers']]} value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })} />}
          </Field>
          <Field label="District">{({ id }) => <Select id={id} placeholder="All districts" options={districtNames} value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} />}</Field>
          <Field label="Title" required error={errors.title} className="sm:col-span-2" hint={`${form.title.length}/60`}>
            {({ id, invalid }) => <Input id={id} invalid={invalid} maxLength={60} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Onion prices up in Pune" />}
          </Field>
          <Field label="Message" required error={errors.message} className="sm:col-span-2" hint={`${form.message.length}/160 · SMS is cut at 160 characters`}>
            {({ id, invalid }) => <Textarea id={id} invalid={invalid} rows={4} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />}
          </Field>
          <fieldset className="sm:col-span-2">
            <legend className="mb-2 text-xs font-semibold text-gray-700">Channels</legend>
            <div className="flex flex-wrap gap-4">
              {channels.map(([id, label]) => (
                <Checkbox
                  key={id}
                  label={label}
                  checked={form.channels.includes(id)}
                  onChange={() => setForm({ ...form, channels: form.channels.includes(id) ? form.channels.filter((c) => c !== id) : [...form.channels, id] })}
                />
              ))}
            </div>
            {errors.channels && (
              <p role="alert" className="mt-1 text-xs text-red-600">
                {errors.channels}
              </p>
            )}
          </fieldset>
        </div>
      </Card>
      <Card title="Summary" className="self-start">
        <p className="text-sm text-gray-500">Will reach</p>
        <p className="text-3xl font-bold text-gray-900">{fmt(reach)}</p>
        <p className="text-sm text-gray-500">
          active {form.audience === 'all' ? 'users' : `${form.audience}s`}
          {form.district ? ` in ${form.district}` : ''}
        </p>
        <div className="mt-4 rounded-xl bg-gray-900 p-3 text-white">
          <p className="text-[11px] text-gray-400">KrushiSetu · now</p>
          <p className="text-sm font-semibold">{form.title || 'Notification title'}</p>
          <p className="line-clamp-2 text-xs text-gray-300">{form.message || 'Your message appears here.'}</p>
        </div>
        <Button type="submit" icon={Send} className="mt-4 w-full">
          Send Now
        </Button>
      </Card>
    </form>
  )
}

// Notifications: alerts for staff, and messages sent to users.
export default function NotificationsPage() {
  const db = useDb()
  const admin = useAdmin()
  const [tab, setTab] = useParam('tab', 'all')
  const unread = db.notifications.filter((n) => !n.read).length
  const list = tab === 'unread' ? db.notifications.filter((n) => !n.read) : db.notifications
  const toggle = (n) => setCollection('notifications', (all) => all.map((x) => (x.id === n.id ? { ...x, read: !x.read } : x)))
  const broadcasts = [...(db.broadcasts ?? [])].reverse()

  return (
    <div>
      <PageHeader
        title="Notifications"
        subtitle="Alerts for the admin team, and messages sent to users."
        crumbs={[['Dashboard', '/admin'], ['Notifications']]}
        actions={
          tab !== 'send' &&
          tab !== 'sent' &&
          unread > 0 && (
            <Button
              variant="secondary"
              icon={CheckCheck}
              onClick={() => {
                setCollection('notifications', (all) => all.map((n) => ({ ...n, read: true })))
                toast('All marked as read')
              }}
            >
              Mark all as read
            </Button>
          )
        }
      />
      <Tabs
        className="mb-4"
        value={tab}
        onChange={(t) => setTab(t === 'all' ? '' : t)}
        tabs={[
          { id: 'all', label: 'All', count: db.notifications.length },
          { id: 'unread', label: 'Unread', count: unread },
          { id: 'send', label: 'Send to Users' },
          { id: 'sent', label: 'Sent', count: broadcasts.length },
        ]}
      />

      {tab === 'send' && <Composer adminName={admin?.name ?? 'Admin'} />}

      {tab === 'sent' && (
        <Card bodyClass="pt-1">
          <DataTable
            noun="messages"
            rows={broadcasts}
            empty={<Empty title="Nothing sent yet" text="Messages you send to users appear here." />}
            columns={[
              { key: 'title', label: 'Message', render: (b) => <span className="block max-w-md"><span className="font-semibold text-gray-900">{b.title}</span><span className="block truncate text-xs text-gray-500">{b.message}</span></span> },
              { key: 'to', label: 'Sent To', render: (b) => `${b.audience === 'all' ? 'All users' : `${b.audience}s`}${b.district ? `, ${b.district}` : ''}` },
              { key: 'channels', label: 'Channels', render: (b) => <span className="flex gap-1">{b.channels.map((c) => <Pill key={c}>{channels.find(([id]) => id === c)?.[1]}</Pill>)}</span> },
              { key: 'reach', label: 'Reach', render: (b) => fmt(b.reach), align: 'right' },
              { key: 'at', label: 'Sent', render: (b) => `${dateTime(b.at)} · ${b.by}` },
            ]}
          />
        </Card>
      )}

      {(tab === 'all' || tab === 'unread') && (
        <Card bodyClass="p-0">
          {list.length === 0 ? (
            <Empty title="You're all caught up" icon={Bell} />
          ) : (
            <ul className="divide-y divide-gray-100">
              {list.map((n) => {
                const Icon = kindIcon[n.kind] ?? Bell
                return (
                  <li key={n.id} className={`flex items-start gap-3 px-5 py-4 ${n.read ? '' : 'bg-green-50/60'}`}>
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-green-700 ring-1 ring-gray-200">
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <Link
                      to={n.link}
                      onClick={() => !n.read && toggle(n)}
                      className="min-w-0 flex-1 rounded focus-visible:outline-2 focus-visible:outline-green-700"
                    >
                      <span className="flex items-center gap-2 text-sm font-semibold text-gray-900">
                        {!n.read && <span className="size-2 rounded-full bg-green-600" aria-label="Unread" />}
                        {n.title}
                      </span>
                      <span className="block text-sm text-gray-600">{n.text}</span>
                      <span className="text-xs text-gray-500">{dateTime(n.at)}</span>
                    </Link>
                    <span className="flex shrink-0 gap-1">
                      <button type="button" title={n.read ? 'Mark as unread' : 'Mark as read'} aria-label={n.read ? 'Mark as unread' : 'Mark as read'} onClick={() => toggle(n)} className="grid size-8 place-items-center rounded-lg text-gray-500 hover:bg-gray-100">
                        {n.read ? <Mail className="size-4" aria-hidden="true" /> : <MailOpen className="size-4" aria-hidden="true" />}
                      </button>
                      <button
                        type="button"
                        title="Delete"
                        aria-label="Delete notification"
                        onClick={() => setCollection('notifications', (all) => all.filter((x) => x.id !== n.id))}
                        className="grid size-8 place-items-center rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      )}
    </div>
  )
}
