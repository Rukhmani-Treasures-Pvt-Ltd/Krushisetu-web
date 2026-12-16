import { useState } from 'react'
import { CheckCircle2, Lock, Phone, Send, StickyNote, UserCheck } from 'lucide-react'
import { Link, Navigate, useParams } from 'react-router'
import { date, dateTime, fmt } from '../../lib/format.js'
import { userPath } from '../../lib/live.js'
import { problem, refresh, send, useServer } from '../../lib/server.js'
import { useAdmin } from '../../lib/session.js'
import { cannedReplies, eventText, needsReply, priorityOptions, statusOptions, topicLabels } from '../../lib/support.js'
import { toast } from '../../lib/toast.js'
import { Avatar, Button, Card, InfoList, LinkButton, PageHeader } from '../../ui/basics.jsx'
import { Pill, StatusBadge } from '../../ui/Badge.jsx'
import { Field, Select, Textarea } from '../../ui/Form.jsx'
import { LoadError, Loading } from '../../ui/Live.jsx'

const crumbs = (last) => [['Dashboard', '/admin'], ['Support', '/admin/support'], [last]]

// After any change: the server sends the ticket back; lists, counts and this page load again.
async function change(path, body, method, done) {
  try {
    await send(path, body, method)
    refresh('/admin/support/')
    toast(done)
    return true
  } catch (error) {
    toast(problem(error), 'error')
    return false
  }
}

// One help ticket: the conversation, a reply box (or an internal note) and the ticket settings.
export default function TicketDetail() {
  const { id } = useParams()
  const valid = /^\d+$/.test(id)
  const { data: t, status, error, reload } = useServer(valid ? `/admin/support/tickets/${id}/` : null)
  if (!valid) return <Navigate to="/admin/support" replace />
  if (!t) {
    return (
      <div>
        <PageHeader title="Support Ticket" crumbs={crumbs(`#${id}`)} />
        <Card>{status === 'error' ? <LoadError error={error} onRetry={reload} /> : <Loading />}</Card>
      </div>
    )
  }
  const path = `/admin/support/tickets/${t.id}/`
  const done = t.status === 'resolved' || t.status === 'closed'

  return (
    <div>
      <PageHeader
        title={t.subject}
        subtitle={`Ticket #${t.id} · ${topicLabels[t.topic] ?? t.topic}`}
        crumbs={crumbs(`#${t.id}`)}
        actions={
          <>
            {needsReply(t) && <Pill tone="red">Needs reply</Pill>}
            <StatusBadge status={t.status} />
            {!done && (
              <Button variant="outline" icon={CheckCircle2} onClick={() => change(path, { status: 'resolved' }, 'PATCH', 'Ticket resolved')}>
                Mark Resolved
              </Button>
            )}
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card title="Conversation" subtitle="Yellow notes are for staff only; the user never sees them." bodyClass="p-0">
          <Conversation ticket={t} />
          <ReplyBox key={t.id} ticket={t} path={path} done={done} />
        </Card>
        <div className="space-y-4">
          <TicketCard ticket={t} path={path} />
          <UserCard ticket={t} />
        </div>
      </div>
    </div>
  )
}

function Conversation({ ticket: t }) {
  const user = t.user
  return (
    <ol className="space-y-4 p-5">
      {t.messages.map((m) => {
        if (m.kind === 'event')
          return (
            <li key={m.id} className="flex items-center gap-3 text-xs text-gray-500">
              <span className="h-px flex-1 bg-gray-200" aria-hidden="true" />
              <span className="text-center">
                {m.internal && <Lock className="mr-1 inline size-3" aria-label="Staff only" />}
                {eventText(m)} · {dateTime(m.at)}
              </span>
              <span className="h-px flex-1 bg-gray-200" aria-hidden="true" />
            </li>
          )
        const fromUser = m.kind === 'user'
        const note = m.kind === 'note'
        const name = fromUser ? (user?.name ?? 'User') : m.by || 'Staff'
        const bubble = fromUser ? 'rounded-tl-sm bg-gray-100 text-gray-900' : note ? 'rounded-tr-sm bg-amber-50 text-amber-950 ring-1 ring-amber-200' : 'rounded-tr-sm bg-green-700 text-white'
        const soft = fromUser ? 'text-gray-600' : note ? 'text-amber-800' : 'text-green-100'
        return (
          <li key={m.id} className={`flex gap-3 ${fromUser ? '' : 'flex-row-reverse'}`}>
            <Avatar name={name} />
            <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 ${bubble}`}>
              <p className={`text-xs font-semibold ${soft}`}>
                {note && <StickyNote className="mr-1 inline size-3" aria-hidden="true" />}
                {name}
                {note ? ' · internal note' : ''}
              </p>
              <p className="text-sm break-words whitespace-pre-line">{m.text}</p>
              <p className={`mt-1 text-[11px] ${fromUser ? 'text-gray-500' : soft}`}>{dateTime(m.at)}</p>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

function ReplyBox({ ticket: t, path, done }) {
  const [text, setText] = useState('')
  const [note, setNote] = useState(false)
  const [busy, setBusy] = useState(false)
  const body = text.trim()

  async function submit(resolve) {
    if (body.length < 2) return toast('Write a message first', 'error')
    setBusy(true)
    const ok = await change(`${path}messages/`, { text: body, note, resolve }, 'POST', note ? 'Note added' : resolve ? 'Reply sent and ticket resolved' : 'Reply sent')
    setBusy(false)
    if (ok) setText((current) => (current.trim() === body ? '' : current)) // keep anything typed meanwhile
  }

  return (
    <form
      className={`border-t border-gray-100 p-5 ${note ? 'bg-amber-50/40' : ''}`}
      onSubmit={(e) => {
        e.preventDefault()
        submit(false)
      }}
    >
      <div className="mb-3 inline-flex rounded-lg bg-gray-100 p-0.5 text-sm" role="group" aria-label="Message type">
        {[[false, `Reply to ${t.user?.name ?? 'user'}`], [true, 'Internal note']].map(([value, label]) => (
          <button
            key={label}
            type="button"
            aria-pressed={note === value}
            onClick={() => setNote(value)}
            className={`rounded-md px-3 py-1.5 font-medium ${note === value ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <label htmlFor="reply" className="sr-only">
        {note ? 'Internal note' : 'Reply'}
      </label>
      <Textarea
        id="reply"
        rows={3}
        maxLength={2000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={note ? 'A note for other staff. The user will not see it.' : 'Type your reply. The user gets a notification.'}
      />
      {!note && (
        <div className="mt-2 flex flex-wrap gap-2">
          {cannedReplies.map((r) => (
            <button key={r} type="button" onClick={() => setText(r)} title={r} className="max-w-64 truncate rounded-full border border-gray-200 px-3 py-1 text-xs text-gray-700 hover:border-green-600 hover:text-green-800">
              {r}
            </button>
          ))}
        </div>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {!note && !done && (
          <Button variant="secondary" onClick={() => submit(true)} disabled={busy || body.length < 2}>
            Reply & Resolve
          </Button>
        )}
        <Button type="submit" icon={note ? StickyNote : Send} disabled={busy}>
          {note ? 'Add Note' : 'Send Reply'}
        </Button>
      </div>
    </form>
  )
}

function TicketCard({ ticket: t, path }) {
  const admin = useAdmin()
  const { data: staff } = useServer('/admin/staff/')
  const members = (staff ?? []).filter((s) => s.isActive || s.id === t.assignee?.id).map((s) => [String(s.id), s.name || s.email])
  if (t.assignee && !members.some(([value]) => value === String(t.assignee.id))) members.push([String(t.assignee.id), t.assignee.name])

  return (
    <Card title="Ticket">
      <div className="space-y-3">
        <Field label="Status">
          {({ id: fid }) => (
            <Select id={fid} options={statusOptions} value={t.status} onChange={(e) => change(path, { status: e.target.value }, 'PATCH', 'Status updated')} />
          )}
        </Field>
        <Field label="Priority">
          {({ id: fid }) => (
            <Select id={fid} options={priorityOptions} value={t.priority} onChange={(e) => change(path, { priority: e.target.value }, 'PATCH', 'Priority updated')} />
          )}
        </Field>
        <Field label="Assigned To">
          {({ id: fid }) => (
            <Select
              id={fid}
              placeholder="Unassigned"
              options={members}
              value={t.assignee ? String(t.assignee.id) : ''}
              onChange={(e) => change(path, { assigneeId: e.target.value ? Number(e.target.value) : null }, 'PATCH', e.target.value ? 'Ticket assigned' : 'Ticket unassigned')}
            />
          )}
        </Field>
        {admin && t.assignee?.id !== admin.id && (
          <Button variant="outline" size="sm" icon={UserCheck} onClick={() => change(path, { assigneeId: admin.id }, 'PATCH', 'You took the ticket')}>
            Assign to Me
          </Button>
        )}
        <InfoList
          items={[
            ['Created', dateTime(t.createdAt)],
            ['Last Activity', dateTime(t.updatedAt)],
            ...(t.resolvedAt ? [['Resolved', dateTime(t.resolvedAt)]] : []),
            ...(t.closedAt ? [['Closed', dateTime(t.closedAt)]] : []),
            ['Replies', fmt(t.replies)],
          ]}
        />
      </div>
    </Card>
  )
}

function UserCard({ ticket: t }) {
  const user = t.user
  const link = userPath(user)
  return (
    <Card title="Raised By" action={link && <LinkButton size="sm" variant="outline" to={link}>Profile</LinkButton>}>
      {user ? (
        <>
          <div className="mb-3 flex items-center gap-3">
            <Avatar name={user.name} size="size-11 text-sm" />
            <div>
              {link ? (
                <Link to={link} className="font-semibold text-gray-900 hover:underline">
                  {user.name}
                </Link>
              ) : (
                <span className="font-semibold text-gray-900">{user.name}</span>
              )}
              <p className="text-sm text-gray-500">
                {user.role === 'buyer' ? 'Buyer' : 'Farmer'}
                {user.district ? ` · ${user.district}` : ''}
                {user.blocked ? ' · Blocked' : ''}
              </p>
            </div>
          </div>
          <InfoList
            items={[
              ['User ID', String(user.id)],
              [
                'Mobile',
                <a key="p" href={`tel:${user.phone}`} className="inline-flex items-center gap-1 text-green-700 hover:underline">
                  <Phone className="size-3.5" aria-hidden="true" />
                  {user.phone}
                </a>,
              ],
              ['Place', [user.district, user.state].filter(Boolean).join(', ') || '—'],
              ['Joined', date(user.joinedAt)],
              ...(user.credits != null ? [['Contact Credits', fmt(user.credits)]] : []),
              ['Other Tickets', fmt(t.otherTickets)],
            ]}
          />
        </>
      ) : (
        <p className="text-sm text-gray-500">This user account was deleted.</p>
      )}
    </Card>
  )
}
