import { useState } from 'react'
import { CheckCircle2, LoaderCircle, Plus, Send } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { SendButton, TicketStatus } from '../../components/HelpParts.jsx'
import { BackLink } from '../../components/RequirementParts.jsx'
import { useT } from '../../lib/i18n.js'
import { panel, useApiData } from '../../lib/requirements.js'
import { closeTicket, helpInput, sendError, writeOnTicket } from '../../lib/support.js'

const when = (at, locale) => new Date(at).toLocaleString(locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

// /help/:id: one question and the conversation with KrushiSetu support.
function TicketPage() {
  const { id } = useParams()
  const t = useT()
  const text = t.support
  const { status, data: ticket, error, reload, replace } = useApiData(`/support/tickets/${id}/`)

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8faf8]">
      <div className="mx-auto max-w-2xl px-4 py-8 md:py-10">
        <BackLink to="/help" label={text.back} />
        {status !== 'ready' ? (
          <div role={status === 'error' ? 'alert' : 'status'} className={`mt-6 text-center text-muted ${panel}`}>
            {status === 'loading' ? (
              <p className="flex items-center justify-center gap-2">
                <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                {text.loading}
              </p>
            ) : error?.status === 404 ? (
              <p>{text.notFound}</p>
            ) : (
              <>
                <p>{text.loadError}</p>
                <button type="button" onClick={reload} className="mt-4 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white">
                  {text.retry}
                </button>
              </>
            )}
          </div>
        ) : (
          <Conversation t={t} ticket={ticket} onChange={replace} />
        )}
      </div>
    </main>
  )
}

function Conversation({ t, ticket, onChange }) {
  const text = t.support
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState('')
  const [failed, setFailed] = useState('')
  const closed = ticket.status === 'closed'

  async function run(kind, action, sent = '') {
    setBusy(kind)
    setFailed('')
    try {
      onChange(await action())
      if (kind === 'reply') setReply((current) => (current.trim() === sent ? '' : current)) // keep anything typed meanwhile
    } catch (error) {
      setFailed(sendError(error))
    } finally {
      setBusy('')
    }
  }

  function send(event) {
    event.preventDefault()
    const message = reply.trim()
    if (message.length < 2) return
    run('reply', () => writeOnTicket(ticket.id, message), message)
  }

  return (
    <>
      <div className="mt-4 mb-6">
        <div className="flex flex-wrap items-center gap-2">
          <TicketStatus t={t} status={ticket.status} />
          <span className="text-sm text-muted">
            {text.number(ticket.id)} · {text.topics[ticket.topic] ?? ticket.topic}
          </span>
        </div>
        <h1 className="mt-2 text-2xl font-bold tracking-tight break-words text-foreground sm:text-3xl">{ticket.subject}</h1>
        <p className="mt-1 text-sm text-muted">{text.askedOn(when(ticket.createdAt, t.locale))}</p>
      </div>

      <ol className="space-y-4" aria-label={text.title}>
        {ticket.messages.map((m) =>
          m.kind === 'event' ? (
            <li key={m.id} className="flex items-center gap-3 text-xs text-muted">
              <span className="h-px flex-1 bg-card-line" aria-hidden="true" />
              <span className="text-center">
                {text.events[m.text] ?? m.text} · {when(m.at, t.locale)}
              </span>
              <span className="h-px flex-1 bg-card-line" aria-hidden="true" />
            </li>
          ) : (
            <li key={m.id} className={`flex ${m.kind === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-3xl px-4 py-3 shadow-sm sm:max-w-[75%] ${m.kind === 'user' ? 'rounded-br-md bg-primary text-white' : 'rounded-bl-md bg-white text-foreground ring-1 ring-card-line'}`}
              >
                <p className={`text-xs font-semibold ${m.kind === 'user' ? 'text-white/80' : 'text-primary'}`}>
                  {m.kind === 'user' ? text.you : m.by ? `${text.team} · ${m.by}` : text.team}
                </p>
                <p className="mt-0.5 text-[15px] leading-relaxed break-words whitespace-pre-line">{m.text}</p>
                <p className={`mt-1 text-[11px] ${m.kind === 'user' ? 'text-white/70' : 'text-muted'}`}>{when(m.at, t.locale)}</p>
              </div>
            </li>
          ),
        )}
      </ol>

      {ticket.status === 'resolved' && <p className="mt-6 rounded-2xl bg-primary-soft px-4 py-3 text-sm text-primary">{text.resolvedNote}</p>}

      {closed ? (
        <div className={`mt-6 text-center ${panel}`}>
          <p className="text-muted">{text.closedNote}</p>
          <Link to="/help/new" className="mt-4 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white">
            <Plus className="size-4" aria-hidden="true" />
            {text.ask}
          </Link>
        </div>
      ) : (
        <form onSubmit={send} className={`mt-6 ${panel}`}>
          <label htmlFor="help-reply" className="mb-1.5 block text-sm font-medium text-foreground">
            {text.reply}
          </label>
          <textarea
            id="help-reply"
            value={reply}
            onChange={(event) => setReply(event.target.value)}
            maxLength={2000}
            rows={3}
            placeholder={text.replyPlaceholder}
            className={`py-3 ${helpInput}`}
          />
          {failed && (
            <p role="alert" className="mt-3 text-sm text-red-600">
              {text.errors[failed]}
            </p>
          )}
          <div className="mt-3 flex flex-wrap-reverse items-center justify-between gap-3">
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() => run('close', () => closeTicket(ticket.id))}
              className="flex h-11 items-center gap-2 rounded-full border-2 border-primary/20 px-4 text-sm font-medium text-foreground transition hover:border-primary/50 disabled:opacity-60"
            >
              {busy === 'close' ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />}
              {text.solved}
            </button>
            <SendButton busy={busy === 'reply'} disabled={Boolean(busy) || reply.trim().length < 2} icon={Send} className="h-11 px-6">
              {text.sendReply}
            </SendButton>
          </div>
        </form>
      )}
    </>
  )
}

export default TicketPage
