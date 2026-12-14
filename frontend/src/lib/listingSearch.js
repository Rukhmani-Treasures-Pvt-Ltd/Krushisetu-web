import { useEffect, useMemo, useState } from 'react'
import { useAccount } from './account.js'
import { api } from './api.js'
import { fromApi, toCardListing } from './cropListings.js'

const PAGE_SIZE = 48
// Wait this long after the last key press before searching, so typing "onion" sends one request.
const TYPING_DELAY = 300

const EMPTY = { key: null, status: 'loading', items: [], count: 0, page: 0, hasMore: false, search: null }

// Explore search, done on the server (Algorithm 1: local names, Hindi/Marathi words, spelling fixes).
// Returns { cards, count, status, search, hasMore, loadingMore, loadMore, reload, stale }.
export function useListingSearch({ q, category, delivery, sort }) {
  const viewer = useAccount()?.id ?? null
  const [typed, setTyped] = useState(q)
  useEffect(() => {
    const timer = setTimeout(() => setTyped(q), TYPING_DELAY)
    return () => clearTimeout(timer)
  }, [q])

  const params = useMemo(() => {
    const next = new URLSearchParams({ pageSize: PAGE_SIZE })
    if (typed.trim()) next.set('q', typed.trim())
    if (category) next.set('category', category)
    if (delivery) next.set('delivery', '1')
    if (sort && sort !== 'newest') next.set('sort', sort)
    return next.toString()
  }, [typed, category, delivery, sort])
  const key = `${viewer}|${params}`

  const [result, setResult] = useState(EMPTY)
  const [attempt, setAttempt] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => {
    // A newer search (or leaving the page) cancels this request.
    const controller = new AbortController()
    api(`/listings/?${params}`, { auth: viewer !== null, signal: controller.signal })
      .then((data) =>
        setResult({ key, status: 'ready', items: data.results, count: data.count, page: 1, hasMore: Boolean(data.next), search: data.search ?? null }),
      )
      .catch(() => {
        if (!controller.signal.aborted) setResult({ ...EMPTY, key, status: 'error' })
      })
    return () => controller.abort()
  }, [key, params, viewer, attempt])

  async function loadMore() {
    if (loadingMore || !result.hasMore || result.key !== key) return
    setLoadingMore(true)
    try {
      const data = await api(`/listings/?${params}&page=${result.page + 1}`, { auth: viewer !== null })
      setResult((current) =>
        current.key === key
          ? { ...current, items: [...current.items, ...data.results], page: current.page + 1, hasMore: Boolean(data.next), count: data.count }
          : current,
      )
    } catch {
      // The button stays; the buyer can press it again.
    } finally {
      setLoadingMore(false)
    }
  }

  const cards = useMemo(() => result.items.map((item) => toCardListing(fromApi(item))), [result.items])
  const stale = result.key !== key
  return {
    cards,
    count: result.count,
    // While a new search is on its way the old cards stay on screen.
    status: stale ? 'loading' : result.status,
    stale,
    search: stale ? null : result.search,
    hasMore: !stale && result.hasMore,
    loadingMore,
    loadMore,
    reload: () => setAttempt((n) => n + 1),
  }
}
