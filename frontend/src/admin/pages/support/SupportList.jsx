import { AlertCircle, Clock, Inbox, MessageSquareWarning, UserCheck } from 'lucide-react'
import { dateTime, fmt } from '../../lib/format.js'
import { useAdmin } from '../../lib/session.js'
import { useRows } from '../../lib/server.js'
import { isActive, needsReply, priorityOptions, priorityTone, statusOptions, ticketPath, topicLabels, topicOptions } from '../../lib/support.js'
import { Pill, StatusBadge } from '../../ui/Badge.jsx'
import { IdLink } from '../../ui/cells.jsx'
import { MoreNote, UserCell } from '../../ui/Live.jsx'
import { ListPage } from '../../ui/ListPage.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'
import { tableEmpty } from '../../ui/tableEmpty.jsx'

// Help tickets raised by farmers and buyers from the website (/help).
export default function SupportList() {
  const admin = useAdmin()
  const result = useRows('/admin/support/tickets/')
  const { rows } = result
  const count = (match) => rows.filter(match).length
  const assignees = [...new Map(rows.filter((t) => t.assignee).map((t) => [String(t.assignee.id), t.assignee.name])).entries()]
  const mine = (t) => isActive(t) && t.assignee?.id === admin?.id

  return (
    <ListPage
      title="Support Tickets"
      subtitle="Questions and problems farmers and buyers send from Help & support. Replies reach them in the app, with a notification."
      crumbs={[['Dashboard', '/admin'], ['Support']]}
      noun="tickets"
      exportName="support-tickets"
      rows={rows}
      dateField="createdAt"
      tabVariant="underline"
      initialSort={{ key: 'updated', dir: 'desc' }}
      empty={tableEmpty(result, 'tickets')}
      before={<MoreNote more={result.more} />}
      tabs={[
        { id: 'active', label: 'Open & In Progress', match: isActive },
        { id: 'reply', label: 'Needs Reply', match: needsReply },
        { id: 'mine', label: 'Assigned to Me', match: mine },
        { id: 'resolved', label: 'Resolved', match: (t) => t.status === 'resolved' },
        { id: 'closed', label: 'Closed', match: (t) => t.status === 'closed' },
        { id: 'all', label: 'All' },
      ]}
      stats={
        <StatGrid className="sm:grid-cols-2 lg:grid-cols-5">
          <StatCard label="Needs Reply" value={fmt(count(needsReply))} icon={MessageSquareWarning} tone="red" to="?tab=reply" hint="the user wrote last" />
          <StatCard label="Open" value={fmt(count((t) => t.status === 'open'))} icon={Inbox} tone="amber" hint="no reply yet" />
          <StatCard label="In Progress" value={fmt(count((t) => t.status === 'in_progress'))} icon={Clock} tone="blue" />
          <StatCard label="High Priority" value={fmt(count((t) => isActive(t) && t.priority === 'high'))} icon={AlertCircle} tone="red" hint="still open" />
          <StatCard label="Assigned to Me" value={fmt(count(mine))} icon={UserCheck} tone="teal" to="?tab=mine" />
        </StatGrid>
      }
      searchPlaceholder="Search by ticket number, subject, name or phone…"
      searchText={(t) => `${t.id} #${t.id} ${t.subject} ${t.user?.name ?? ''} ${t.user?.phone ?? ''} ${t.last?.text ?? ''}`}
      filters={[
        { key: 'priority', label: 'Priority', options: priorityOptions, quick: true },
        { key: 'topic', label: 'Topic', options: topicOptions, quick: true },
        {
          key: 'assignee', label: 'Assigned To', options: [['none', 'Unassigned'], ...assignees], quick: true,
          match: (t, v) => (v === 'none' ? !t.assignee : String(t.assignee?.id) === v),
        },
        { key: 'role', label: 'User Type', options: [['farmer', 'Farmer'], ['buyer', 'Buyer']], match: (t, v) => t.user?.role === v },
        { key: 'status', label: 'Status', options: statusOptions },
      ]}
      columns={[
        { key: 'id', label: 'Ticket', render: (t) => <IdLink to={ticketPath(t)}>#{t.id}</IdLink>, sort: (t) => t.id },
        {
          key: 'subject', label: 'Subject', sort: (t) => t.subject.toLowerCase(), csv: (t) => t.subject,
          render: (t) => (
            <span className="block max-w-xs whitespace-normal">
              <span className="font-medium text-gray-900">{t.subject}</span>
              {needsReply(t) && (
                <span className="ml-2 align-middle">
                  <Pill tone="red">Needs reply</Pill>
                </span>
              )}
              {t.last && <span className="mt-0.5 line-clamp-1 block text-xs text-gray-500">{t.last.kind === 'staff' ? 'Staff: ' : ''}{t.last.text}</span>}
            </span>
          ),
        },
        { key: 'user', label: 'Raised By', render: (t) => <UserCell user={t.user} sub={t.user?.role === 'buyer' ? 'Buyer' : 'Farmer'} />, sort: (t) => t.user?.name ?? '', csv: (t) => t.user?.name },
        { key: 'topic', label: 'Topic', render: (t) => topicLabels[t.topic] ?? t.topic, sort: (t) => t.topic, csv: (t) => topicLabels[t.topic] },
        { key: 'priority', label: 'Priority', render: (t) => <Pill tone={priorityTone[t.priority]}>{t.priority}</Pill>, sort: (t) => ['high', 'medium', 'low'].indexOf(t.priority) },
        { key: 'assignee', label: 'Assigned To', render: (t) => t.assignee?.name ?? <span className="text-gray-500">Unassigned</span>, sort: (t) => t.assignee?.name ?? '', csv: (t) => t.assignee?.name ?? '' },
        { key: 'replies', label: 'Replies', render: (t) => fmt(t.replies), sort: (t) => t.replies, align: 'right' },
        { key: 'updated', label: 'Last Activity', render: (t) => dateTime(t.updatedAt), sort: (t) => t.updatedAt, csv: (t) => dateTime(t.updatedAt) },
        { key: 'status', label: 'Status', render: (t) => <StatusBadge status={t.status} />, sort: (t) => t.status },
      ]}
    />
  )
}
