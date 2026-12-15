import { useEffect, useState } from 'react'
import { useAccount } from './account.js'
import { api } from './api.js'

const NONE = []
// Wait this long after a key press before asking, so fast typing sends few requests.
const DELAY = 150

// Search suggestions (Algorithm 7) for what is in the box: [{kind, key, text, count, query, category?}].
// While the next answer loads, the previous list stays, so it does not flicker on every key.
export function useSuggestions(text) {
  const viewer = useAccount()?.id ?? null
  const typed = text.trim()
  const [result, setResult] = useState({ typed: '', items: NONE })

  useEffect(() => {
    if (!typed) return undefined
    const controller = new AbortController()
    const timer = setTimeout(() => {
      api(`/listings/suggest/?q=${encodeURIComponent(typed)}`, { auth: viewer !== null, signal: controller.signal })
        .then((data) => setResult({ typed, items: data.suggestions }))
        .catch(() => {}) // no suggestions is fine: the search itself still works
    }, DELAY)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [typed, viewer])

  return typed && result.typed ? result.items : NONE
}
