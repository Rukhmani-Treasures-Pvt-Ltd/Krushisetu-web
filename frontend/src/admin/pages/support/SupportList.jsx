import { AlertCircle, CheckCircle2, Clock, Inbox } from 'lucide-react'
import { useDb } from '../../lib/db.js'
import { dateTime, fmt } from '../../lib/format.js'
import { Pill, StatusBadge } from '../../ui/Badge.jsx'
import { IdLink, PersonCell } from '../../ui/cells.jsx'
import { ListPage } from '../../ui/ListPage.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'

const priorityTone = { high: 'red', medium: 'amber', low: 'gray' }

// Support tickets raised by farmers and buyers.
export default function SupportList() {
  const db = useDb()
  const people = new Map(db.users.map((u) => [u.id, u]))
  const count = (s) => db.tickets.filter((t) => t.status === s).length
  const staff = db.staff.filter((s) => s.status === 'active').map((s) => s.name)

  return (
    <ListPage
      title="Support Tickets"
      subtitle="Questions and problems raised by farmers and buyers."
      crumbs={[['Dashboard', '/admin'], ['Support']]}
      noun="tickets"
      exportName="support-tickets"
      rows={db.tickets}
      dateField="createdAt"
      tabVariant="underline"
      tabs={[
        { id: 'active', label: 'Open & In Progress', match: (t) => t.status === 'open' || t.status === 'in_progress' },
        { id: 'resolved', label: 'Resolved', match: (t) => t.status === 'resolved' },
        { id: 'closed', label: 'Closed', match: (t) => t.status === 'closed' },
        { id: 'all', label: 'All' },
      ]}
      stats={
        <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Open" value={fmt(count('open'))} icon={Inbox} tone="amber" />
          <StatCard label="In Progress" value={fmt(count('in_progress'))} icon={Clock} tone="blue" />
          <StatCard label="High Priority" value={fmt(db.tickets.filter((t) => t.priority === 'high' && ['open', 'in_progress'].includes(t.status)).length)} icon={AlertCircle} tone="red" hint="still open" />
          <StatCard label="Resolved" value={fmt(count('resolved') + count('closed'))} icon={CheckCircle2} tone="teal" />
        </StatGrid>
      }
      searchPlaceholder="Search by ticket ID, subject or user…"
      searchText={(t) => `${t.id} ${t.subject} ${people.get(t.userId)?.name ?? ''} ${people.get(t.userId)?.phone ?? ''}`}
      filters={[
        { key: 'priority', label: 'Priority', options: [['high', 'High'], ['medium', 'Medium'], ['low', 'Low']], quick: true },
        { key: 'assignee', label: 'Assigned To', options: staff, quick: true },
        { key: 'role', label: 'User Type', options: [['farmer', 'Farmer'], ['buyer', 'Buyer']], match: (t, v) => people.get(t.userId)?.role === v },
      ]}
      columns={[
        { key: 'id', label: 'Ticket', render: (t) => <IdLink to={`/admin/support/${t.id}`}>{t.id}</IdLink>, sort: (t) => t.id },
        { key: 'subject', label: 'Subject', render: (t) => <span className="block max-w-xs font-medium whitespace-normal text-gray-900">{t.subject}</span>, sort: (t) => t.subject },
        { key: 'user', label: 'Raised By', render: (t) => <PersonCell user={people.get(t.userId)} sub={people.get(t.userId)?.role === 'buyer' ? 'Buyer' : 'Farmer'} />, csv: (t) => people.get(t.userId)?.name },
        { key: 'priority', label: 'Priority', render: (t) => <Pill tone={priorityTone[t.priority]}>{t.priority}</Pill>, sort: (t) => ['high', 'medium', 'low'].indexOf(t.priority) },
        { key: 'assignee', label: 'Assigned To', render: (t) => t.assignee || 'Unassigned', sort: (t) => t.assignee },
        { key: 'messages', label: 'Replies', render: (t) => t.messages.length - 1, align: 'right' },
        { key: 'created', label: 'Created', render: (t) => dateTime(t.createdAt), sort: (t) => t.createdAt, csv: (t) => dateTime(t.createdAt) },
        { key: 'status', label: 'Status', render: (t) => <StatusBadge status={t.status} />, sort: (t) => t.status },
      ]}
    />
  )
}
