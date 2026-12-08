import { CreditCard, FileText, Handshake, LogIn, MessageSquare, Phone, ShoppingBasket, Sprout, StickyNote, UserPlus } from 'lucide-react'
import { Link } from 'react-router'
import { dateTime } from '../lib/format.js'
import { Empty } from './basics.jsx'

const kinds = {
  join: [UserPlus, 'bg-green-100 text-green-700'],
  login: [LogIn, 'bg-gray-100 text-gray-600'],
  listing: [Sprout, 'bg-green-100 text-green-700'],
  requirement: [ShoppingBasket, 'bg-amber-100 text-amber-700'],
  connection: [Handshake, 'bg-blue-100 text-blue-700'],
  payment: [CreditCard, 'bg-violet-100 text-violet-700'],
  document: [FileText, 'bg-teal-100 text-teal-700'],
  note: [StickyNote, 'bg-yellow-100 text-yellow-800'],
  message: [MessageSquare, 'bg-violet-100 text-violet-700'],
  call: [Phone, 'bg-blue-100 text-blue-700'],
}

// events: [{ at, kind, title, text, link? }], newest first.
export function Timeline({ events, empty = 'No activity yet.' }) {
  if (!events.length) return <Empty title={empty} />
  return (
    <ol className="relative">
      {events.map((event, i) => {
        const [Icon, tone] = kinds[event.kind] ?? kinds.note
        return (
          <li key={`${event.at}-${i}`} className="relative flex gap-3 pb-5 last:pb-0">
            {i < events.length - 1 && <span className="absolute top-9 bottom-0 left-4 w-px bg-gray-200" aria-hidden="true" />}
            <span className={`relative grid size-8 shrink-0 place-items-center rounded-full ${tone}`}>
              <Icon className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="text-sm font-semibold text-gray-900">{event.title}</p>
                <time dateTime={event.at} className="text-xs text-gray-500">
                  {dateTime(event.at)}
                </time>
              </div>
              <p className="text-sm text-gray-600">
                {event.link ? (
                  <Link to={event.link} className="hover:text-green-700 hover:underline">
                    {event.text}
                  </Link>
                ) : (
                  event.text
                )}
              </p>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
