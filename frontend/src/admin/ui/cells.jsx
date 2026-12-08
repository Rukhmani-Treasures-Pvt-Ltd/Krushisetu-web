import { BadgeCheck, Sprout } from 'lucide-react'
import { Link } from 'react-router'
import { cropImage, cropName, personLink } from '../lib/derive.js'
import { Avatar } from './basics.jsx'

// A farmer or buyer in a table: photo/initials, name (linked) and a second line.
export function PersonCell({ user, sub, link = true }) {
  if (!user) return <span className="text-gray-400">Deleted user</span>
  const name = (
    <span className="flex items-center gap-1 font-semibold text-gray-900">
      {user.name}
      {user.verified && <BadgeCheck className="size-3.5 text-green-600" role="img" aria-label="Verified" />}
    </span>
  )
  return (
    <span className="flex items-center gap-2.5">
      <Avatar name={user.name} photo={user.photo} size="size-8 text-[11px]" />
      <span className="min-w-0 leading-tight">
        {link ? (
          <Link to={personLink(user)} className="hover:text-green-700 hover:underline">
            {name}
          </Link>
        ) : (
          name
        )}
        <span className="block text-xs text-gray-500">{sub ?? user.id}</span>
      </span>
    </span>
  )
}

export function CropCell({ crop, sub, to }) {
  const image = cropImage(crop)
  const body = (
    <span className="flex items-center gap-2.5">
      {image ? (
        <img src={image} alt="" className="size-8 shrink-0 rounded-lg object-cover" />
      ) : (
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-green-50 text-green-700">
          <Sprout className="size-4" aria-hidden="true" />
        </span>
      )}
      <span className="leading-tight">
        <span className="block font-semibold text-gray-900">{cropName(crop)}</span>
        {sub && <span className="block text-xs text-gray-500">{sub}</span>}
      </span>
    </span>
  )
  return to ? (
    <Link to={to} className="hover:[&_.font-semibold]:text-green-700 hover:[&_.font-semibold]:underline">
      {body}
    </Link>
  ) : (
    body
  )
}

export function IdLink({ to, children }) {
  return (
    <Link to={to} className="font-mono text-xs font-semibold text-green-800 hover:underline">
      {children}
    </Link>
  )
}
