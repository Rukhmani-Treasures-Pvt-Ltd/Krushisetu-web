// Blog posts and FAQs (/api/content/...). Public: no sign-in needed, so no token is sent.
import { useEffect, useState } from 'react'
import { api } from './api.js'

const get = (path) => api(path, { auth: false })

export const blogCategories = ['crop_guide', 'market', 'tips', 'government', 'platform']
export const faqCategories = ['general', 'farmers', 'buyers', 'payments', 'account']

// The FAQ in the reader's language, or English when it is not translated.
export const faqText = (faq, language) => faq.text[language] ?? faq.text.en

export const postDate = (day, locale) => new Date(`${day}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })

// "Was this helpful?": asked once per FAQ in this browser.
const VOTES = 'krushisetu.faqVotes'
const readVotes = () => {
  try {
    return JSON.parse(localStorage.getItem(VOTES)) ?? {}
  } catch {
    return {}
  }
}
export const votedOn = (id) => readVotes()[id]
export function voteFaq(id, helpful) {
  localStorage.setItem(VOTES, JSON.stringify({ ...readVotes(), [id]: helpful ? 'yes' : 'no' }))
  return api(`/content/faqs/${id}/vote/`, { method: 'POST', body: { helpful }, auth: false }).catch(() => {})
}

// Loads `path` (nothing while it is null): { status, data, reload }.
export function usePublic(path) {
  const [state, setState] = useState({ path: null, status: 'loading', data: null, error: null })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!path) return
    let current = true
    get(path)
      .then((data) => current && setState({ path, status: 'ready', data, error: null }))
      .catch((error) => current && setState({ path, status: 'error', data: null, error }))
    return () => {
      current = false
    }
  }, [path, attempt])
  const mine = state.path === path
  return { status: mine ? state.status : 'loading', data: mine ? state.data : null, error: mine ? state.error : null, reload: () => setAttempt((n) => n + 1) }
}

// FAQs: all of them, or (with a question) the best matches. The question is sent once typing
// pauses for 300 ms, and only when it has 4 letters or more. searchOnly: load nothing without one.
export function useFaqs(question = '', { category = '', searchOnly = false } = {}) {
  const wanted = question.trim().length >= 4 ? question.trim().slice(0, 200) : ''
  const [query, setQuery] = useState(wanted)
  useEffect(() => {
    const timer = setTimeout(() => setQuery(wanted), wanted ? 300 : 0)
    return () => clearTimeout(timer)
  }, [wanted])
  const params = new URLSearchParams()
  if (query) params.set('q', query)
  if (category) params.set('category', category)
  const result = usePublic(searchOnly && !query ? null : `/content/faqs/?${params}`)
  return { ...result, items: result.data?.results ?? [], searching: Boolean(query) }
}

// Published posts, 12 at a time.
export function usePosts(category) {
  const [query, setQuery] = useState({ category, page: 1, attempt: 0 })
  if (query.category !== category) setQuery({ category, page: 1, attempt: query.attempt }) // a new category starts at page 1
  const [state, setState] = useState({ key: null, items: [], next: false, status: 'loading' })
  const key = `${query.category}:${query.attempt}`

  useEffect(() => {
    let current = true
    const params = new URLSearchParams({ page: query.page })
    if (query.category) params.set('category', query.category)
    get(`/content/articles/?${params}`)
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
  }, [query.category, query.page, key])

  const mine = state.key === key
  return {
    items: mine ? state.items : [],
    status: mine ? state.status : 'loading',
    more: mine && state.next,
    showMore: () => setQuery((q) => ({ ...q, page: q.page + 1 })),
    reload: () => setQuery((q) => ({ ...q, page: 1, attempt: q.attempt + 1 })),
  }
}
