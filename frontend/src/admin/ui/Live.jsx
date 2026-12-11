import { AlertTriangle, ClipboardList, Loader2, Sprout } from 'lucide-react'
import { Link } from 'react-router'
import { date } from '../lib/format.js'
import { categoryLabel, listingPath, requirementPath, userPath } from '../lib/live.js'
import { problem } from '../lib/server.js'
import { Avatar, Button, Empty } from './basics.jsx'

export function Loading({ label = 'Loading…' }) {
  return (
    <p className="flex items-center justify-center gap-2 py-12 text-sm text-gray-500" role="status">
      <Loader2 className="size-5 animate-spin text-green-700" aria-hidden="true" />
      {label}
    </p>
  )
}

export function LoadError({ error, onRetry }) {
  return (
    <Empty
      icon={AlertTriangle}
      title="Could not load this"
      text={problem(error)}
      action={
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      }
    />
  )
}

// Lists load up to 500 rows; say so when there are more.
export function MoreNote({ more }) {
  if (!more) return null
  return <p className="mb-3 rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-800">Showing the newest 500. Use search to find older records.</p>
}

// A banner for a whole page, e.g. "Payments are in test mode".
export function Notice({ tone = 'amber', children }) {
  const tones = { amber: 'border-amber-200 bg-amber-50 text-amber-900', red: 'border-red-200 bg-red-50 text-red-800', blue: 'border-blue-200 bg-blue-50 text-blue-900' }
  return <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${tones[tone]}`}>{children}</div>
}

// A farmer or buyer from the API ({ id, name, phone, role, photo? }); removed accounts are not linked.
export function UserCell({ user, sub }) {
  if (!user) return <span className="text-gray-400">—</span>
  const path = userPath(user)
  return (
    <span className="flex items-center gap-2.5">
      <Avatar name={user.name} photo={user.photo} size="size-8 text-[11px]" />
      <span className="min-w-0 leading-tight">
        {path ? (
          <Link to={path} className="font-semibold text-gray-900 hover:text-green-700 hover:underline">
            {user.name}
          </Link>
        ) : (
          <span className="font-semibold text-gray-500">{user.name}</span>
        )}
        <span className="block text-xs text-gray-500">{sub ?? user.phone}</span>
      </span>
    </span>
  )
}

// Whether the buyer can still see the farmer's number (unlocks last 15 days).
export function UnlockExpiry({ unlock }) {
  return unlock.visible ? (
    <span className="whitespace-nowrap text-green-700">Until {date(unlock.expiresAt)}</span>
  ) : (
    <span className="whitespace-nowrap text-gray-500">Expired {date(unlock.expiresAt)}</span>
  )
}

export function ListingCell({ listing }) {
  const photo = listing.photos?.[0]
  return (
    <Link to={listingPath(listing)} className="flex items-center gap-2.5 hover:[&_.font-semibold]:text-green-700 hover:[&_.font-semibold]:underline">
      {photo ? (
        <img src={photo} alt="" className="size-9 shrink-0 rounded-lg object-cover" />
      ) : (
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-green-50 text-green-700">
          <Sprout className="size-4" aria-hidden="true" />
        </span>
      )}
      <span className="leading-tight">
        <span className="block font-semibold text-gray-900">{listing.title}</span>
        <span className="block text-xs text-gray-500">
          {categoryLabel(listing.category)} · #{listing.id}
        </span>
      </span>
    </Link>
  )
}

export function RequirementCell({ requirement }) {
  return (
    <Link to={requirementPath(requirement)} className="flex items-center gap-2.5 hover:[&_.font-semibold]:text-green-700 hover:[&_.font-semibold]:underline">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-violet-50 text-violet-700">
        <ClipboardList className="size-4" aria-hidden="true" />
      </span>
      <span className="leading-tight">
        <span className="block font-semibold text-gray-900">{requirement.title}</span>
        <span className="block text-xs text-gray-500">
          {categoryLabel(requirement.category)} · #{requirement.id}
        </span>
      </span>
    </Link>
  )
}
