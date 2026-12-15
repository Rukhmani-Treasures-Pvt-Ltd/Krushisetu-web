import { useEffect, useState } from 'react'
import { api } from './api.js'

// The buyer's interest profile (Algorithm 5): { personalise, items: [{key, score}], categories: [{key, score}] }.
// The server learns it from searches, opens, saves, unlocks and requirements; this only shows and controls it.
export function useInterests(account) {
  const [state, setState] = useState({ status: 'loading', data: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    api('/buyer/interests/')
      .then((data) => current && setState({ status: 'ready', data }))
      .catch(() => current && setState({ status: 'error', data: null }))
    return () => {
      current = false
    }
  }, [account?.id, attempt])

  // Both throw ApiError, so the caller can show a message.
  async function setPersonalise(on) {
    const data = await api('/buyer/interests/', { method: 'PATCH', body: { personalise: on } })
    setState({ status: 'ready', data })
  }
  async function clear() {
    const data = await api('/buyer/interests/', { method: 'DELETE' })
    setState({ status: 'ready', data })
  }

  function retry() {
    setState({ status: 'loading', data: null })
    setAttempt((n) => n + 1)
  }

  return { ...state, setPersonalise, clear, retry }
}
