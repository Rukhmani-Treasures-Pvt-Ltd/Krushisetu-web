import { Bell, CalendarClock, ClipboardList, CreditCard, HandCoins, LifeBuoy, Mail, MailOpen, Megaphone, Package, Phone, ReceiptIndianRupee, Rocket, Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import { useT } from '../lib/i18n.js'
import { describe, notifications, useNotificationList } from '../lib/notifications.js'
import { timeAgo } from '../lib/time.js'

const look = {
  offer: [HandCoins, 'bg-primary-soft text-primary'],
  requirement_status: [ClipboardList, 'bg-slate-100 text-slate-600'],
  requirement_ending: [CalendarClock, 'bg-amber-50 text-amber-600'],
  credits: [CreditCard, 'bg-amber-50 text-amber-600'],
  contact_taken: [Phone, 'bg-primary-soft text-primary'],
  requirement_match: [ClipboardList, 'bg-sky-50 text-sky-700'],
  listing_status: [Package, 'bg-slate-100 text-slate-600'],
  boost_ending: [Rocket, 'bg-amber-50 text-amber-600'],
  boost_ended: [Rocket, 'bg-slate-100 text-slate-600'],
  broadcast: [Megaphone, 'bg-primary-soft text-primary'],
  ticket_reply: [LifeBuoy, 'bg-blue-50 text-blue-600'],
  ticket_status: [LifeBuoy, 'bg-blue-50 text-blue-600'],
  payment_refunded: [ReceiptIndianRupee, 'bg-sky-50 text-sky-700'],
}

// A list of notifications. compact: the bell (no buttons, two lines of text).
export function NotificationList({ items, compact = false, onOpen }) {
  const t = useT()
  const text = t.notes
  const open = (item) => {
    if (!item.read) notifications.markRead(item.id).catch(() => {})
    onOpen?.(item)
  }

  return (
    <ul className={compact ? 'p-1' : 'stagger space-y-3'}>
      {items.map((item) => {
        const { title, text: detail } = describe(item, t)
        const [Icon, color] = look[item.kind] ?? [Bell, 'bg-primary-soft text-primary']
        const body = (
          <>
            <span className={`grid shrink-0 place-items-center rounded-full ${compact ? 'size-9' : 'size-11'} ${color}`}>
              <Icon className={compact ? 'size-4' : 'size-5'} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1 text-left">
              <span className={`flex items-start gap-2 text-sm text-foreground ${item.read ? 'font-medium' : 'font-semibold'}`}>
                <span className="min-w-0 break-words">{title}</span>
                {!item.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label={text.unread} />}
              </span>
              {detail && <span className={`block text-sm break-words text-muted ${compact ? 'line-clamp-2' : ''}`}>{detail}</span>}
              <span className="mt-0.5 block text-xs text-muted/80">{timeAgo(item.createdAt, t.locale)}</span>
            </span>
          </>
        )
        const rowClass = compact
          ? `flex w-full gap-3 rounded-2xl px-3 py-2.5 transition hover:bg-primary-soft/50 ${item.read ? '' : 'bg-primary-soft/30'}`
          : 'flex min-w-0 flex-1 gap-3 rounded-2xl'
        const content = item.link ? (
          <Link to={item.link} onClick={() => open(item)} className={rowClass}>
            {body}
          </Link>
        ) : (
          <button type="button" onClick={() => open(item)} className={rowClass}>
            {body}
          </button>
        )
        if (compact) return <li key={item.id}>{content}</li>
        return (
          <li key={item.id} className={`flex items-start gap-2 rounded-[28px] p-4 shadow-sm ring-1 ring-card-line sm:p-5 ${item.read ? 'bg-white' : 'bg-[#f3faf4]'}`}>
            {content}
            <span className="flex shrink-0 flex-col gap-1 sm:flex-row">
              <button
                type="button"
                title={item.read ? text.markUnread : text.markRead}
                aria-label={item.read ? text.markUnread : text.markRead}
                onClick={() => notifications.markRead(item.id, !item.read).catch(() => {})}
                className="grid size-9 place-items-center rounded-full text-muted transition hover:bg-primary-soft hover:text-primary"
              >
                {item.read ? <Mail className="size-4" aria-hidden="true" /> : <MailOpen className="size-4" aria-hidden="true" />}
              </button>
              <button
                type="button"
                title={text.remove}
                aria-label={text.remove}
                onClick={() => notifications.remove(item.id).catch(() => {})}
                className="grid size-9 place-items-center rounded-full text-muted transition hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

// What opens under the bell in the header.
export function BellPanel({ onClose }) {
  const t = useT()
  const text = t.notes
  const unread = notifications.useUnreadCount()
  const { items, status } = useNotificationList({ pageSize: 6 })

  return (
    <div className="w-[min(22rem,calc(100vw-2rem))]">
      <div className="flex items-center justify-between gap-2 border-b border-card-line px-4 pt-4 pb-3">
        <p className="font-semibold text-foreground">{text.title}</p>
        {unread > 0 && (
          <button type="button" onClick={() => notifications.markAllRead().catch(() => {})} className="text-xs font-semibold text-primary hover:underline">
            {text.markAllRead}
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <div role="status" className="px-6 py-8 text-center">
          <Bell className="mx-auto size-8 text-muted/50" aria-hidden="true" />
          <p className="mt-2 font-medium text-foreground">{status === 'loading' ? text.loading : status === 'error' ? text.loadError : text.empty}</p>
          {status === 'ready' && <p className="mt-1 text-xs text-muted">{t.header.caughtUp}</p>}
        </div>
      ) : (
        <div className="max-h-[min(24rem,60vh)] overflow-y-auto">
          <NotificationList items={items} compact onOpen={onClose} />
        </div>
      )}
      <Link to="/notifications" onClick={onClose} className="block border-t border-card-line px-4 py-3 text-center text-sm font-semibold text-primary hover:bg-primary-soft/40">
        {text.seeAll}
      </Link>
    </div>
  )
}
