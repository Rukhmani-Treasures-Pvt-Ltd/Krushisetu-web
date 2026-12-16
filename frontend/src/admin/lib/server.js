import { useEffect, useSyncExternalStore } from 'react'
import { adminApi } from './session.js'

// Reading the admin API (/api/admin/...). Each path is kept in memory, so going back to a page
// shows it at once; it is fetched again in the background every time a page opens it.
//   const { data, status, error, reload } = useServer('/admin/stats/')
// status: 'loading' (nothing yet) | 'ready' | 'error'. loading: a fetch is running (also when data is shown).
const cache = new Map()
const listeners = new Set()
let version = 0

function put(path, entry) {
  cache.set(path, entry)
  version += 1
  listeners.forEach((listener) => listener())
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

async function load(path) {
  const current = cache.get(path)
  if (current?.loading) return
  put(path, { ...current, status: current?.data === undefined ? 'loading' : current.status, loading: true })
  try {
    put(path, { status: 'ready', data: await adminApi(path) })
  } catch (error) {
    put(path, { status: 'error', error, data: current?.data })
  }
}

export function useServer(path) {
  useSyncExternalStore(subscribe, () => version)
  useEffect(() => {
    if (path) load(path)
  }, [path])
  const entry = path ? cache.get(path) : undefined
  return { data: entry?.data, status: entry?.status ?? 'loading', loading: Boolean(entry?.loading), error: entry?.error, reload: () => path && load(path) }
}

// A paged list endpoint, loaded in one go (up to 500 rows) so the table can search, filter and
// sort in the browser. `more` is true when the server has more rows than were loaded.
export function useRows(path) {
  const separator = path.includes('?') ? '&' : '?'
  const result = useServer(`${path}${separator}pageSize=500`)
  const rows = result.data?.results ?? []
  return { ...result, rows, more: (result.data?.count ?? 0) > rows.length }
}

// After a change: fetch again every loaded path that starts with one of these.
export function refresh(...prefixes) {
  for (const path of cache.keys()) if (prefixes.some((prefix) => path.startsWith(prefix))) load(path)
}

// Sends a change: send('/admin/users/4/block/', { reason }). Throws ApiError.
export const send = (path, body, method = 'POST') => adminApi(path, { method, body })

// The server's message for a failed request, in words for the staff member.
export function problem(error) {
  if (!error) return ''
  if (error.code === 'network') return 'Could not reach the server. Check that the backend is running.'
  if (error.status === 403) return error.message || 'You do not have permission to do this.'
  if (error.status === 404) return 'Not found. It may have been removed.'
  if (error.code === 'invalid') {
    const first = Object.values(error.body ?? {}).flat()[0]
    return typeof first === 'string' ? first : 'Please check the details and try again.'
  }
  return error.message || 'Something went wrong. Try again.'
}
