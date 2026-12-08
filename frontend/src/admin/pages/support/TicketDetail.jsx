import { useState } from 'react'
import { CheckCircle2, Phone, Send } from 'lucide-react'
import { Link, Navigate, useParams } from 'react-router'
import { updateRecord, useDb } from '../../lib/db.js'
import { personLink } from '../../lib/derive.js'
import { dateTime } from '../../lib/format.js'
import { useAdmin } from '../../lib/session.js'
import { toast } from '../../lib/toast.js'
import { Avatar, Button, Card, InfoList, LinkButton, PageHeader } from '../../ui/basics.jsx'
import { StatusBadge } from '../../ui/Badge.jsx'
import { Field, Select, Textarea } from '../../ui/Form.jsx'

const replies = [
  'Thank you for reaching out. We are looking into it and will update you shortly.',
  'Your issue has been fixed. Please restart the app and try again.',
  'Please share a screenshot of the problem on WhatsApp at 98765 00000.',
  'Your payment has been verified and your plan is now active.',
]

// One support ticket: the conversation, a reply box and the ticket settings.
export default function TicketDetail() {
  const { id } = useParams()
  const db = useDb()
  const admin = useAdmin()
  const [text, setText] = useState('')
  const t = db.tickets.find((x) => x.id === id)
  if (!t) return <Navigate to="/admin/support" replace />
  const user = db.users.find((u) => u.id === t.userId)
  const staff = db.staff.filter((s) => s.status === 'active').map((s) => s.name)
  const done = t.status === 'resolved' || t.status === 'closed'

  function reply(resolve) {
    const body = text.trim()
    if (!body && !resolve) return toast('Write a reply first', 'error')
    updateRecord('tickets', t.id, (x) => ({
      messages: body ? [...x.messages, { from: 'staff', by: admin?.name ?? 'Admin', text: body, at: new Date().toISOString() }] : x.messages,
      status: resolve ? 'resolved' : x.status === 'open' ? 'in_progress' : x.status,
      assignee: x.assignee || admin?.name || '',
    }))
    setText('')
    toast(resolve ? 'Ticket resolved' : 'Reply sent')
  }

  return (
    <div>
      <PageHeader
        title={t.subject}
        crumbs={[['Dashboard', '/admin'], ['Support', '/admin/support'], [t.id]]}
        actions={
          <>
            <StatusBadge status={t.status} />
            {!done && (
              <Button variant="outline" icon={CheckCircle2} onClick={() => reply(true)}>
                Mark Resolved
              </Button>
            )}
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card title="Conversation" bodyClass="p-0">
          <ol className="space-y-4 p-5">
            {t.messages.map((m, i) => {
              const mine = m.from === 'staff'
              return (
                <li key={i} className={`flex gap-3 ${mine ? 'flex-row-reverse' : ''}`}>
                  <Avatar name={mine ? m.by : (user?.name ?? 'User')} photo={mine ? undefined : user?.photo} />
                  <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 ${mine ? 'rounded-tr-sm bg-green-700 text-white' : 'rounded-tl-sm bg-gray-100 text-gray-900'}`}>
                    <p className={`text-xs font-semibold ${mine ? 'text-green-100' : 'text-gray-600'}`}>{mine ? m.by : (user?.name ?? 'User')}</p>
                    <p className="text-sm whitespace-pre-line">{m.text}</p>
                    <p className={`mt-1 text-[11px] ${mine ? 'text-green-100' : 'text-gray-500'}`}>{dateTime(m.at)}</p>
                  </div>
                </li>
              )
            })}
          </ol>
          <form
            className="border-t border-gray-100 p-5"
            onSubmit={(e) => {
              e.preventDefault()
              reply(false)
            }}
          >
            <label htmlFor="reply" className="mb-1.5 block text-xs font-semibold text-gray-700">
              Reply to {user?.name ?? 'user'}
            </label>
            <Textarea id="reply" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Type your reply…" />
            <div className="mt-2 flex flex-wrap gap-2">
              {replies.map((r) => (
                <button key={r} type="button" onClick={() => setText(r)} className="max-w-64 truncate rounded-full border border-gray-200 px-3 py-1 text-xs text-gray-700 hover:border-green-600 hover:text-green-800">
                  {r}
                </button>
              ))}
            </div>
            <div className="mt-3 flex justify-end gap-2">
              {!done && (
                <Button variant="secondary" onClick={() => reply(true)} disabled={!text.trim()}>
                  Reply & Resolve
                </Button>
              )}
              <Button type="submit" icon={Send}>
                Send Reply
              </Button>
            </div>
          </form>
        </Card>

        <div className="space-y-4">
          <Card title="Ticket">
            <div className="space-y-3">
              <Field label="Status">
                {({ id: fid }) => (
                  <Select
                    id={fid}
                    options={[['open', 'Open'], ['in_progress', 'In Progress'], ['resolved', 'Resolved'], ['closed', 'Closed']]}
                    value={t.status}
                    onChange={(e) => {
                      updateRecord('tickets', t.id, { status: e.target.value })
                      toast('Status updated')
                    }}
                  />
                )}
              </Field>
              <Field label="Priority">
                {({ id: fid }) => (
                  <Select
                    id={fid}
                    options={[['high', 'High'], ['medium', 'Medium'], ['low', 'Low']]}
                    value={t.priority}
                    onChange={(e) => {
                      updateRecord('tickets', t.id, { priority: e.target.value })
                      toast('Priority updated')
                    }}
                  />
                )}
              </Field>
              <Field label="Assigned To">
                {({ id: fid }) => (
                  <Select
                    id={fid}
                    placeholder="Unassigned"
                    options={staff}
                    value={t.assignee}
                    onChange={(e) => {
                      updateRecord('tickets', t.id, { assignee: e.target.value })
                      toast(e.target.value ? `Assigned to ${e.target.value}` : 'Unassigned')
                    }}
                  />
                )}
              </Field>
              <p className="text-xs text-gray-500">Created {dateTime(t.createdAt)}</p>
            </div>
          </Card>
          <Card title="Raised By" action={user && <LinkButton size="sm" variant="outline" to={personLink(user)}>Profile</LinkButton>}>
            {user ? (
              <>
                <div className="mb-3 flex items-center gap-3">
                  <Avatar name={user.name} photo={user.photo} size="size-11 text-sm" />
                  <div>
                    <Link to={personLink(user)} className="font-semibold text-gray-900 hover:underline">
                      {user.name}
                    </Link>
                    <p className="text-sm text-gray-500">{user.role === 'buyer' ? 'Buyer' : 'Farmer'} · {user.district}</p>
                  </div>
                </div>
                <InfoList
                  items={[
                    ['User ID', user.id],
                    ['Mobile', <a key="p" href={`tel:+91${user.phone}`} className="inline-flex items-center gap-1 text-green-700 hover:underline"><Phone className="size-3.5" aria-hidden="true" />+91 {user.phone}</a>],
                    ['Plan', db.plans.find((p) => p.id === user.planId)?.name ?? 'Free Plan'],
                    ['Other Tickets', String(db.tickets.filter((x) => x.userId === user.id && x.id !== t.id).length)],
                  ]}
                />
              </>
            ) : (
              <p className="text-sm text-gray-500">This user account was deleted.</p>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
