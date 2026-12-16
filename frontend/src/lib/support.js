// Help tickets (/api/support/tickets/): the signed-in farmer or buyer asks KrushiSetu a question.
import { useEffect, useState } from 'react'
import { api } from './api.js'

// Form styles shared by the help pages.
export const helpInput =
  'w-full rounded-2xl border-2 border-card-line bg-white px-4 text-foreground outline-none transition placeholder:text-muted focus:border-primary'
export const helpLabel = 'mb-1.5 block text-sm font-medium text-foreground'

export const topics = ['listing', 'requirement', 'contacts', 'boost', 'payment', 'account', 'other']

export const openTicket = (body) => api('/support/tickets/', { method: 'POST', body })
export const writeOnTicket = (id, text) => api(`/support/tickets/${id}/messages/`, { method: 'POST', body: { text } })
export const closeTicket = (id) => api(`/support/tickets/${id}/close/`, { method: 'POST' })

// The key in t.support.errors for a failed send.
export function sendError(error) {
  if (error?.status === 429) return 'throttled'
  if (['too_many_open', 'ticket_closed', 'network'].includes(error?.code)) return error.code
  return 'other'
}

// Support answered and the user has not written back yet.
export const hasNewReply = (ticket) => ticket.waitingOn === 'user' && (ticket.status === 'open' || ticket.status === 'in_progress')

// The user's tickets, `show` = 'active' (open, in progress, solved) or 'done' (closed), 20 at a time.
export function useTickets(show) {
  const [query, setQuery] = useState({ show, page: 1, attempt: 0 })
  if (query.show !== show) setQuery({ show, page: 1, attempt: query.attempt }) // a new tab starts at page 1
  const [state, setState] = useState({ key: null, items: [], next: false, status: 'loading' })
  const key = `${query.show}:${query.attempt}`

  useEffect(() => {
    let current = true
    api(`/support/tickets/?show=${query.show}&page=${query.page}`)
      .then((data) => {
        if (!current) return
        setState((old) => ({
          key,
          items: query.page === 1 || old.key !== key ? data.results : [...old.items, ...data.results],
          next: Boolean(data.next),
          status: 'ready',
        }))
      })
      .catch(() => current && setState((old) => ({ ...old, key, status: 'error' })))
    return () => {
      current = false
    }
  }, [query.show, query.page, key])

  const mine = state.key === key
  return {
    items: mine ? state.items : [],
    status: mine ? state.status : 'loading',
    more: mine && state.next,
    showMore: () => setQuery((q) => ({ ...q, page: q.page + 1 })),
    reload: () => setQuery((q) => ({ ...q, page: 1, attempt: q.attempt + 1 })),
  }
}
