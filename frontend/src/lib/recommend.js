import { useEffect, useMemo, useState } from 'react'
import { api } from './api.js'
import { fromApi, toCardListing } from './cropListings.js'

const NONE = []

// "Recommended for you" (Algorithm 6) for the signed-in buyer: listings of the crops they showed interest in,
// or popular listings near them while nothing is learned yet. basedOn: { items: ['onion'], categories: [...] }.
export function useRecommendations(account, limit = 8) {
  const viewer = account?.id ?? null
  const key = `${viewer}|${limit}`
  const [result, setResult] = useState({ key: null, items: NONE, basedOn: null })

  useEffect(() => {
    if (viewer === null) return undefined
    const controller = new AbortController()
    api(`/buyer/recommendations/?limit=${limit}`, { signal: controller.signal })
      .then((data) => setResult({ key, items: data.results, basedOn: data.basedOn }))
      .catch(() => {
        if (!controller.signal.aborted) setResult({ key, items: NONE, basedOn: null })
      })
    return () => controller.abort()
  }, [key, limit, viewer])

  const current = result.key === key
  const items = current ? result.items : NONE
  const cards = useMemo(() => items.map((item) => toCardListing(fromApi(item))), [items])
  return { cards, basedOn: current ? result.basedOn : null, ready: current }
}
