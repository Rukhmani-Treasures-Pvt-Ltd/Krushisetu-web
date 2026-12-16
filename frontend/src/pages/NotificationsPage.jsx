import { ArrowLeft, Bell, CheckCheck } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { NotificationList } from '../components/Notifications.jsx'
import { useT } from '../lib/i18n.js'
import { notifications, useNotificationList } from '../lib/notifications.js'

// /notifications: everything the signed-in farmer or buyer was told, newest first.
function NotificationsPage() {
  const t = useT()
  const text = t.notes
  const [params, setParams] = useSearchParams()
  const unreadOnly = params.get('show') === 'unread'
  const unread = notifications.useUnreadCount()
  const { items, status, more, showMore, reload } = useNotificationList({ unreadOnly })
  const tabs = [
    ['all', text.all],
    ['unread', `${text.unread}${unread ? ` (${unread})` : ''}`],
  ]

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8faf8]">
      <div className="mx-auto max-w-3xl px-4 py-8 md:py-10">
        <Link to="/" className="group inline-flex items-center gap-2 text-sm text-muted transition hover:text-foreground">
          <ArrowLeft className="size-4 transition group-hover:-translate-x-1" aria-hidden="true" />
          {t.nav.home}
        </Link>
        <div className="mt-4 mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">{text.title}</h1>
            <p className="mt-1 text-muted">{unread ? text.unreadCount(unread) : text.emptyUnread}</p>
          </div>
          {unread > 0 && (
            <button
              type="button"
              onClick={() => notifications.markAllRead().catch(() => {})}
              className="flex items-center gap-2 rounded-full bg-primary-soft px-4 py-2 text-sm font-semibold text-primary transition hover:bg-primary-soft/70"
            >
              <CheckCheck className="size-4" aria-hidden="true" />
              {text.markAllRead}
            </button>
          )}
        </div>

        <div role="tablist" aria-label={text.title} className="mb-5 inline-flex rounded-full bg-white p-1 shadow-sm ring-1 ring-card-line">
          {tabs.map(([id, label]) => {
            const selected = (id === 'unread') === unreadOnly
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setParams(id === 'unread' ? { show: 'unread' } : {}, { replace: true })}
                className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${selected ? 'bg-primary text-white' : 'text-muted hover:text-foreground'}`}
              >
                {label}
              </button>
            )
          })}
        </div>

        {items.length === 0 && status !== 'ready' ? (
          <div role="status" className="rounded-[32px] bg-white px-6 py-14 text-center text-muted shadow-sm ring-1 ring-card-line">
            <p>{status === 'error' ? text.loadError : text.loading}</p>
            {status === 'error' && (
              <button type="button" onClick={reload} className="mt-4 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white">
                {text.retry}
              </button>
            )}
          </div>
        ) : items.length === 0 ? (
          <div className="animate-fade-up rounded-[32px] bg-white px-6 py-14 text-center shadow-sm ring-1 ring-card-line">
            <Bell className="mx-auto size-12 text-muted" strokeWidth={1.5} aria-hidden="true" />
            <p className="mt-4 text-xl font-medium text-foreground">{unreadOnly ? text.emptyUnread : text.empty}</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{text.emptyText}</p>
          </div>
        ) : (
          <>
            <NotificationList items={items} />
            {more && (
              <div className="mt-6 text-center">
                <button type="button" onClick={showMore} className="rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-primary shadow-sm ring-1 ring-card-line hover:bg-primary-soft/40">
                  {text.loadMore}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  )
}

export default NotificationsPage
