import { useEffect, useMemo, useState } from 'react'
import { useAccount } from './account.js'
import { api } from './api.js'
import { fromApi, toCardListing } from './cropListings.js'

const NONE = []

// Boosted listings for the Sponsored rows (Smart Boost): one per farmer, ordered by score + bonus for
// this viewer, and turned by one place every hour on the server so every boosted farmer gets turns.
// The row reloads itself when the server's turn changes (`rotatesAt`).
export function useSponsoredListings(limit = 8) {
  const viewer = useAccount()?.id ?? null
  const key = `${viewer}|${limit}`
  const [result, setResult] = useState({ key: null, items: [], rotatesAt: null })
  const [turn, setTurn] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    api(`/listings/sponsored/?limit=${limit}`, { auth: viewer !== null, signal: controller.signal })
      .then((data) => setResult({ key, items: data.results, rotatesAt: data.rotatesAt }))
      .catch(() => {
        if (!controller.signal.aborted) setResult({ key, items: [], rotatesAt: null })
      })
    return () => controller.abort()
  }, [key, limit, viewer, turn])

  useEffect(() => {
    if (!result.rotatesAt) return undefined
    // A couple of seconds after the hour, so the server has turned the row.
    const wait = Math.min(Math.max(Date.parse(result.rotatesAt) - Date.now(), 0) + 2000, 2 ** 31 - 1)
    const timer = setTimeout(() => setTurn((n) => n + 1), wait)
    return () => clearTimeout(timer)
  }, [result.rotatesAt])

  const items = result.key === key ? result.items : NONE
  const cards = useMemo(() => items.map((item) => toCardListing(fromApi(item))), [items])
  return { cards, ready: result.key === key }
}
