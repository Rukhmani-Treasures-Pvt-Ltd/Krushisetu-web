import { CheckCircle2, Circle, Clock, XCircle } from 'lucide-react'

const tones = {
  green: 'bg-green-50 text-green-800 ring-green-600/20',
  amber: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  red: 'bg-red-50 text-red-700 ring-red-600/20',
  blue: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  violet: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  gray: 'bg-gray-100 text-gray-700 ring-gray-500/20',
}

// Each status has a colour, a word and an icon, so it never relies on colour alone.
const statuses = {
  active: ['green', 'Active'],
  verified: ['green', 'Verified'],
  successful: ['green', 'Successful'],
  connected: ['green', 'Connected'],
  published: ['green', 'Published'],
  completed: ['green', 'Completed'],
  approved: ['green', 'Approved'],
  processed: ['green', 'Processed'],
  settled: ['green', 'Settled'],
  resolved: ['green', 'Resolved'],
  matched: ['blue', 'Matched'],
  shortlisted: ['blue', 'Shortlisted'],
  sold: ['blue', 'Sold'],
  in_progress: ['blue', 'In Progress'],
  in_discussion: ['blue', 'In Discussion'],
  scheduled: ['violet', 'Scheduled'],
  new: ['violet', 'New'],
  open: ['amber', 'Open'],
  pending: ['amber', 'Pending'],
  requested: ['amber', 'Pending'],
  expiring: ['amber', 'Expiring'],
  draft: ['amber', 'Draft'],
  needs_review: ['amber', 'Needs Review'],
  pending_verification: ['amber', 'Pending'],
  rejected: ['red', 'Rejected'],
  failed: ['red', 'Failed'],
  cancelled: ['red', 'Cancelled'],
  blocked: ['red', 'Blocked'],
  expired: ['gray', 'Expired'],
  inactive: ['gray', 'Inactive'],
  closed: ['gray', 'Closed'],
  refunded: ['violet', 'Refunded'],
}
const icons = { green: CheckCircle2, amber: Clock, red: XCircle }

export function StatusBadge({ status, label }) {
  const [tone, text] = statuses[status] ?? ['gray', String(status ?? '').replace(/_/g, ' ')]
  const Icon = icons[tone] ?? Circle
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap capitalize ring-1 ring-inset ${tones[tone]}`}>
      <Icon className="size-3" aria-hidden="true" />
      {label ?? text}
    </span>
  )
}

export function Pill({ tone = 'gray', children }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset ${tones[tone]}`}>{children}</span>
}
