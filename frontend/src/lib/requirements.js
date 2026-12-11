import { useEffect, useState } from 'react'
import { api } from './api.js'
import { listingTitle } from '../data/sellOptions.js'
import { rememberUnlock } from './buyer.js'
import { stateLabel } from './indianStates.js'

// Buyer requirements (/api/requirements/): buyers post what they need, farmers send offers.

const DAY = 86400000

// 'YYYY-MM-DD' for a day `offset` days from today, in local time (for <input type="date">).
export function dayText(offset = 0) {
  const d = new Date(Date.now() + offset * DAY)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Whole days from today to a 'YYYY-MM-DD' date (0 = today).
export function daysUntil(dateText) {
  const [y, m, d] = dateText.split('-').map(Number)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((new Date(y, m - 1, d).getTime() - today.getTime()) / DAY)
}

export const formatDay = (dateText, locale) => {
  const [y, m, d] = dateText.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
}

export const rupees = (value) => `₹${Number(value).toLocaleString('en-IN')}`
export const requirementTitle = (t, requirement) => listingTitle(requirement, t.categories[requirement.category])
export const amount = (t, quantity, unit) => `${Number(quantity).toLocaleString('en-IN')} ${t.units[unit] ?? unit}`
export const place = (t, who) => [who.district, stateLabel(t, who.state)].filter(Boolean).join(', ')
export const panel = 'rounded-[28px] bg-white p-5 shadow-sm ring-1 ring-card-line sm:p-6'

// Loads `path` (none while it is null) and reloads on request: { status, data, error, reload, replace }.
export function useApiData(path) {
  const [state, setState] = useState({ path: null, status: 'loading', data: null, error: null })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!path) return
    let current = true
    api(path)
      .then((data) => current && setState({ path, status: 'ready', data, error: null }))
      .catch((error) => current && setState({ path, status: 'error', data: null, error }))
    return () => {
      current = false
    }
  }, [path, attempt])
  const mine = state.path === path
  return {
    status: mine ? state.status : 'loading',
    data: mine ? state.data : null,
    error: mine ? state.error : null,
    reload: () => setAttempt((n) => n + 1),
    replace: (data) => setState({ path, status: 'ready', data, error: null }),
  }
}

// The form's text fields as the API wants them.
function toBody(draft) {
  return {
    category: draft.category,
    variety: draft.variety.trim(),
    quantity: Number(draft.quantity),
    unit: draft.unit,
    price: draft.price === '' ? null : Number(draft.price),
    neededBy: draft.neededBy,
    state: draft.state,
    district: draft.district.trim(),
    note: draft.note.trim(),
  }
}

export const postRequirement = (draft) => api('/requirements/', { method: 'POST', body: toBody(draft) })
export const saveRequirement = (id, draft) => api(`/requirements/${id}/`, { method: 'PATCH', body: toBody(draft) })
export const setRequirementStatus = (id, status) => api(`/requirements/${id}/`, { method: 'PATCH', body: { status } })

export const sendOffer = (id, offer) =>
  api(`/requirements/${id}/offer/`, {
    method: 'PUT',
    body: {
      price: Number(offer.price),
      quantity: Number(offer.quantity),
      message: offer.message.trim(),
      listingId: offer.listingId ? Number(offer.listingId) : null,
    },
  })
export const withdrawOffer = (id) => api(`/requirements/${id}/offer/`, { method: 'DELETE' })

// Gets an offering farmer's number (1 credit unless still visible). Throws ApiError ('no_credits').
export async function unlockOffer(requirementId, offerId) {
  return rememberUnlock(await api(`/requirements/${requirementId}/offers/${offerId}/unlock/`, { method: 'POST' }))
}

// Error code from an ApiError, as a key of t.req.errors.
export const errorKey = (error, errors) => (error?.code in errors ? error.code : error?.code === 'server_error' ? 'server' : error?.code === 'network' ? 'network' : 'invalid')
