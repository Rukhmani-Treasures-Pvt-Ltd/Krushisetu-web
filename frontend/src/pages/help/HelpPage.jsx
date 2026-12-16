import { ChevronRight, LifeBuoy, LoaderCircle, Plus } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { FaqList } from '../../components/FaqList.jsx'
import { BackLink } from '../../components/RequirementParts.jsx'
import { TicketStatus } from '../../components/HelpParts.jsx'
import { useFaqs } from '../../lib/content.js'
import { useT } from '../../lib/i18n.js'
import { hasNewReply, useTickets } from '../../lib/support.js'
import { timeAgo } from '../../lib/time.js'

const box = 'rounded-[28px] bg-white shadow-sm ring-1 ring-card-line'

// /help: the farmer's or buyer's questions to KrushiSetu, and a button to ask a new one.
function HelpPage({ account }) {
  const t = useT()
  const text = t.support
  const [params, setParams] = useSearchParams()
  const show = params.get('show') === 'done' ? 'done' : 'active'
  const { items, status, more, showMore, reload } = useTickets(show)

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8faf8]">
      <div className="mx-auto max-w-3xl px-4 py-8 md:py-10">
        <BackLink to="/profile" label={t.header.myProfile} />
        <div className="mt-4 mb-6 flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-xl">
            <h1 className="text-3xl font-bold tracking-tight text-foreground">{text.title}</h1>
            <p className="mt-1 text-muted">{text.intro}</p>
          </div>
          <Link
            to="/help/new"
            className="shine flex h-12 items-center gap-2 rounded-full bg-primary px-6 font-semibold text-white shadow-lg shadow-primary/20 transition hover:bg-primary/90"
          >
            <Plus className="size-4" aria-hidden="true" />
            {text.ask}
          </Link>
        </div>

        <div role="tablist" aria-label={text.title} className="mb-5 inline-flex rounded-full bg-white p-1 shadow-sm ring-1 ring-card-line">
          {['active', 'done'].map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={show === id}
              onClick={() => setParams(id === 'done' ? { show: 'done' } : {}, { replace: true })}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${show === id ? 'bg-primary text-white' : 'text-muted hover:text-foreground'}`}
            >
              {text.tabs[id]}
            </button>
          ))}
        </div>

        {items.length === 0 && status !== 'ready' ? (
          <div role="status" className={`${box} px-6 py-14 text-center text-muted`}>
            {status === 'error' ? (
              <>
                <p>{text.loadError}</p>
                <button type="button" onClick={reload} className="mt-4 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white">
                  {text.retry}
                </button>
              </>
            ) : (
              <p className="flex items-center justify-center gap-2">
                <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                {text.loading}
              </p>
            )}
          </div>
        ) : items.length === 0 ? (
          <div className={`${box} animate-fade-up px-6 py-14 text-center`}>
            <LifeBuoy className="mx-auto size-12 text-muted" strokeWidth={1.5} aria-hidden="true" />
            <p className="mt-4 text-xl font-medium text-foreground">{show === 'done' ? text.emptyDone : text.empty}</p>
            {show === 'active' && <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{text.emptyText}</p>}
          </div>
        ) : (
          <>
            <ul className={`${box} divide-y divide-card-line overflow-hidden`}>
              {items.map((ticket) => (
                <li key={ticket.id}>
                  <TicketRow t={t} ticket={ticket} />
                </li>
              ))}
            </ul>
            {more && (
              <div className="mt-6 text-center">
                <button type="button" onClick={showMore} className="rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-primary shadow-sm ring-1 ring-card-line hover:bg-primary-soft/40">
                  {text.loadMore}
                </button>
              </div>
            )}
          </>
        )}

        <CommonQuestions t={t} role={account.role} />

        <p className="mt-8 text-center text-sm text-muted">
          {text.otherWays}{' '}
          <a href="mailto:support@krushisetu.com" className="font-medium text-primary hover:underline">
            support@krushisetu.com
          </a>
        </p>
      </div>
    </main>
  )
}

// The first few FAQs, the ones for this user's role first. Hidden when there are none.
function CommonQuestions({ t, role }) {
  const { items } = useFaqs()
  if (!items.length) return null
  const mine = role === 'buyer' ? 'buyers' : 'farmers'
  const shown = [...items].sort((a, b) => (b.category === mine) - (a.category === mine)).slice(0, 5)
  return (
    <section aria-labelledby="common-questions" className="mt-10">
      <div className="mb-3 flex items-end justify-between gap-3">
        <h2 id="common-questions" className="text-lg font-semibold text-foreground">
          {t.content.faq.common}
        </h2>
        <Link to="/faq" className="text-sm font-semibold text-primary hover:underline">
          {t.content.faq.seeAll}
        </Link>
      </div>
      <FaqList t={t} items={shown} />
    </section>
  )
}

function TicketRow({ t, ticket }) {
  const text = t.support
  const fresh = hasNewReply(ticket)
  const last = ticket.last
  return (
    <Link to={`/help/${ticket.id}`} className={`flex items-start gap-3 px-5 py-4 transition hover:bg-primary-soft/30 ${fresh ? 'bg-blue-50/40' : ''}`}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 font-semibold break-words text-foreground">{ticket.subject}</p>
          {fresh && <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-bold text-white">{text.newReply}</span>}
        </div>
        <p className="mt-0.5 text-xs text-muted">
          {text.number(ticket.id)} · {text.topics[ticket.topic] ?? ticket.topic} · {timeAgo(ticket.updatedAt, t.locale)}
        </p>
        {last && (
          <p className="mt-1.5 line-clamp-2 text-sm break-words text-muted">
            <span className="font-medium text-foreground">{last.kind === 'staff' ? text.team : text.you}:</span> {last.text}
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <TicketStatus t={t} status={ticket.status} />
        <ChevronRight className="size-4 text-muted" aria-hidden="true" />
      </div>
    </Link>
  )
}

export default HelpPage
