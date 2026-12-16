import { useState } from 'react'
import { Bell, CheckCheck, ClipboardList, CreditCard, LifeBuoy, Mail, MailOpen, Megaphone, Rocket, Send, Smartphone, Sprout, Trash2, UserPlus } from 'lucide-react'
import { Link } from 'react-router'
import { indianStates } from '../../lib/indianStates.js'
import { useNotificationList } from '../../lib/notifications.js'
import { placePath, usePlaceList } from '../../lib/places.js'
import { dateTime, fmt } from '../lib/format.js'
import { audienceLabels, sentTo, staffNotifications, staffText } from '../lib/notifications.js'
import { problem, refresh, send, useRows, useServer } from '../lib/server.js'
import { toast } from '../lib/toast.js'
import { useParam } from '../lib/useParam.js'
import { Button, Card, Empty, PageHeader } from '../ui/basics.jsx'
import { Pill } from '../ui/Badge.jsx'
import { DataTable } from '../ui/DataTable.jsx'
import { Field, Input, Select, Textarea } from '../ui/Form.jsx'
import { Tabs } from '../ui/Tabs.jsx'

const kindIcon = { new_user: UserPlus, new_listing: Sprout, new_requirement: ClipboardList, pack_bought: CreditCard, boost_bought: Rocket, broadcast: Megaphone, new_ticket: LifeBuoy, ticket_message: LifeBuoy, ticket_assigned: LifeBuoy }
const audienceOptions = Object.entries(audienceLabels)
const stateChoices = indianStates.map((state) => [state, state])

// Sends a message to farmers and/or buyers, optionally in one state or district. Each user gets it in
// the app the next time they open it (within 30 days). SMS and push wait for the providers at launch.
function Composer() {
  const blank = { title: '', message: '', audience: 'all', state: '', district: '' }
  const [form, setForm] = useState(blank)
  const [errors, setErrors] = useState({})
  const [sending, setSending] = useState(false)
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value, ...(key === 'state' && { district: '' }) }))
  const districts = usePlaceList(placePath('district', { state: form.state }))
  const query = new URLSearchParams({ audience: form.audience, state: form.state, district: form.district })
  const reach = useServer(`/admin/broadcasts/reach/?${query}`)

  async function submit(e) {
    e.preventDefault()
    const next = {}
    if (!form.title.trim()) next.title = 'Add a title'
    if (!form.message.trim()) next.message = 'Write a message'
    setErrors(next)
    if (Object.keys(next).length) return
    setSending(true)
    try {
      const sent = await send('/admin/broadcasts/', form)
      toast(`Sent to ${fmt(sent.reach)} user${sent.reach === 1 ? '' : 's'}. They see it the next time they open the app.`)
      setForm(blank)
      refresh('/admin/broadcasts/')
    } catch (error) {
      toast(problem(error), 'error')
    } finally {
      setSending(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <Card title="Send Notification" subtitle="A message in the app for farmers and buyers">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Send To" className="sm:col-span-2">
            {({ id }) => <Select id={id} options={audienceOptions} value={form.audience} onChange={set('audience')} />}
          </Field>
          <Field label="State">{({ id }) => <Select id={id} placeholder="All states" options={stateChoices} value={form.state} onChange={set('state')} />}</Field>
          <Field label="District" hint={form.state ? '' : 'Pick a state first'}>
            {({ id }) => (
              <Select
                id={id}
                placeholder={form.state ? 'All districts' : '—'}
                disabled={!form.state || districts.status !== 'ready'}
                options={districts.items.map((d) => [d.name, d.name])}
                value={form.district}
                onChange={set('district')}
              />
            )}
          </Field>
          <Field label="Title" required error={errors.title} className="sm:col-span-2" hint={`${form.title.length}/60`}>
            {({ id, invalid }) => <Input id={id} invalid={invalid} maxLength={60} value={form.title} onChange={set('title')} placeholder="e.g. Onion prices up in Pune" />}
          </Field>
          <Field label="Message" required error={errors.message} className="sm:col-span-2" hint={`${form.message.length}/300`}>
            {({ id, invalid }) => <Textarea id={id} invalid={invalid} rows={4} maxLength={300} value={form.message} onChange={set('message')} />}
          </Field>
          <div className="sm:col-span-2">
            <p className="mb-2 text-xs font-semibold text-gray-700">Channels</p>
            <div className="flex flex-wrap gap-2">
              <Pill tone="green">
                <Bell className="size-3" aria-hidden="true" /> In the app
              </Pill>
              <Pill>
                <Smartphone className="size-3" aria-hidden="true" /> SMS and push: after launch
              </Pill>
            </div>
          </div>
        </div>
      </Card>
      <Card title="Summary" className="self-start">
        <p className="text-sm text-gray-500">Will reach</p>
        <p className="text-3xl font-bold text-gray-900" aria-live="polite">
          {reach.data ? fmt(reach.data.reach) : '…'}
        </p>
        <p className="text-sm text-gray-500">
          active {audienceLabels[form.audience].toLowerCase()}
          {form.district ? ` in ${form.district}` : form.state ? ` in ${form.state}` : ''}
        </p>
        <div className="mt-4 rounded-xl bg-gray-900 p-3 text-white">
          <p className="text-[11px] text-gray-400">KrushiSetu · now</p>
          <p className="text-sm font-semibold">{form.title || 'Notification title'}</p>
          <p className="line-clamp-2 text-xs text-gray-300">{form.message || 'Your message appears here.'}</p>
        </div>
        <Button type="submit" icon={Send} className="mt-4 w-full" disabled={sending}>
          {sending ? 'Sending…' : 'Send Now'}
        </Button>
      </Card>
    </form>
  )
}

function SentList() {
  const result = useRows('/admin/broadcasts/')
  return (
    <Card bodyClass="pt-1">
      <DataTable
        noun="messages"
        rows={result.rows}
        empty={<Empty title={result.status === 'loading' ? 'Loading…' : result.status === 'error' ? problem(result.error) : 'Nothing sent yet'} text="Messages you send to users appear here." />}
        columns={[
          { key: 'title', label: 'Message', render: (b) => <span className="block max-w-md"><span className="font-semibold text-gray-900">{b.title}</span><span className="block truncate text-xs text-gray-500">{b.message}</span></span> },
          { key: 'to', label: 'Sent To', render: sentTo },
          { key: 'reach', label: 'Reach', render: (b) => fmt(b.reach), align: 'right', sort: (b) => b.reach },
          { key: 'delivered', label: 'Received', render: (b) => fmt(b.delivered), align: 'right', sort: (b) => b.delivered },
          { key: 'sentAt', label: 'Sent', render: (b) => `${dateTime(b.sentAt)} · ${b.sentBy}`, sort: (b) => b.sentAt },
        ]}
      />
    </Card>
  )
}

function AlertList({ unreadOnly }) {
  const { items, status, more, showMore, reload } = useNotificationList({ unreadOnly, pageSize: 50 }, staffNotifications)
  const act = (promise) => promise.catch((error) => toast(problem(error), 'error'))

  if (items.length === 0)
    return (
      <Card>
        {status === 'ready' ? (
          <Empty title="You're all caught up" icon={Bell} text="New farmers and buyers, listings, requirements, packs and boosts appear here." />
        ) : (
          <Empty title={status === 'error' ? 'Could not load notifications' : 'Loading…'} icon={Bell} action={status === 'error' && <Button onClick={reload}>Try again</Button>} />
        )}
      </Card>
    )
  return (
    <Card bodyClass="p-0">
      <ul className="divide-y divide-gray-100">
        {items.map((n) => {
          const Icon = kindIcon[n.kind] ?? Bell
          const { title, text } = staffText(n)
          return (
            <li key={n.id} className={`flex items-start gap-3 px-5 py-4 ${n.read ? '' : 'bg-green-50/60'}`}>
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-green-700 ring-1 ring-gray-200">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <Link
                to={n.link || '/admin/notifications'}
                onClick={() => !n.read && act(staffNotifications.markRead(n.id))}
                className="min-w-0 flex-1 rounded focus-visible:outline-2 focus-visible:outline-green-700"
              >
                <span className="flex items-center gap-2 text-sm font-semibold text-gray-900">
                  {!n.read && <span className="size-2 shrink-0 rounded-full bg-green-600" aria-label="Unread" />}
                  {title}
                </span>
                <span className="block text-sm text-gray-600">{text}</span>
                <span className="text-xs text-gray-500">{dateTime(n.createdAt)}</span>
              </Link>
              <span className="flex shrink-0 gap-1">
                <button type="button" title={n.read ? 'Mark as unread' : 'Mark as read'} aria-label={n.read ? 'Mark as unread' : 'Mark as read'} onClick={() => act(staffNotifications.markRead(n.id, !n.read))} className="grid size-8 place-items-center rounded-lg text-gray-500 hover:bg-gray-100">
                  {n.read ? <Mail className="size-4" aria-hidden="true" /> : <MailOpen className="size-4" aria-hidden="true" />}
                </button>
                <button type="button" title="Delete" aria-label="Delete notification" onClick={() => act(staffNotifications.remove(n.id))} className="grid size-8 place-items-center rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-600">
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </span>
            </li>
          )
        })}
      </ul>
      {more && (
        <div className="border-t border-gray-100 p-3 text-center">
          <Button variant="secondary" onClick={showMore}>
            Show more
          </Button>
        </div>
      )}
    </Card>
  )
}

// Notifications: alerts for staff (from the server), and messages sent to users.
export default function NotificationsPage() {
  const [tab, setTab] = useParam('tab', 'all')
  const unread = staffNotifications.useUnreadCount()
  const sent = useServer('/admin/broadcasts/?pageSize=1')

  return (
    <div>
      <PageHeader
        title="Notifications"
        subtitle="Alerts for the admin team, and messages sent to farmers and buyers."
        crumbs={[['Dashboard', '/admin'], ['Notifications']]}
        actions={
          (tab === 'all' || tab === 'unread') &&
          unread > 0 && (
            <Button
              variant="secondary"
              icon={CheckCheck}
              onClick={() =>
                staffNotifications
                  .markAllRead()
                  .then(() => toast('All marked as read'))
                  .catch((error) => toast(problem(error), 'error'))
              }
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
          { id: 'all', label: 'All' },
          { id: 'unread', label: 'Unread', count: unread },
          { id: 'send', label: 'Send to Users' },
          { id: 'sent', label: 'Sent', count: sent.data?.count },
        ]}
      />
      {tab === 'send' && <Composer />}
      {tab === 'sent' && <SentList />}
      {(tab === 'all' || tab === 'unread') && <AlertList key={tab} unreadOnly={tab === 'unread'} />}
    </div>
  )
}
