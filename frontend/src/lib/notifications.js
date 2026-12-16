import { useEffect, useState, useSyncExternalStore } from 'react'
import { api } from './api.js'

// Notifications (backend /api/notifications/, docs/Notifications-Module.md).
// One store per sign-in: the website (farmers, buyers) and the admin panel (staff) each make
// their own with their API client. The unread count is shared by the bell, the page and the
// sidebar badge; it is asked for every minute while the tab is open, and at once when the tab
// comes back into view. Asking also lets the server make due reminders and broadcasts.
const POLL_MS = 60 * 1000

export function createNotifications(request) {
  let unread = 0
  let version = 0 // bumped on every change, so open lists know to load again
  let active = 0
  let timer = null
  const listeners = new Set()
  const emit = () => listeners.forEach((listener) => listener())

  function setUnread(value) {
    if (typeof value !== 'number') return
    unread = value
    emit()
  }

  function changed(value) {
    version += 1
    setUnread(value)
  }

  async function refreshCount() {
    try {
      const { unread: value } = await request('/notifications/unread/')
      if (value !== unread) changed(value)
    } catch {
      // Offline or signed out: keep the last number.
    }
  }

  const onVisible = () => document.visibilityState === 'visible' && refreshCount()

  // Polling runs while at least one component uses the count.
  function start() {
    active += 1
    if (active > 1) return
    refreshCount()
    timer = setInterval(() => document.visibilityState === 'visible' && refreshCount(), POLL_MS)
    document.addEventListener('visibilitychange', onVisible)
  }

  function stop() {
    active -= 1
    if (active > 0) return
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisible)
  }

  function subscribe(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  // const unread = useUnreadCount(signedIn)
  function useUnreadCount(enabled = true) {
    useEffect(() => {
      if (!enabled) return undefined
      start()
      return stop
    }, [enabled])
    return useSyncExternalStore(subscribe, () => unread)
  }

  // Changes the list made somewhere else (the bell, the page) bump this.
  const useVersion = () => useSyncExternalStore(subscribe, () => version)

  async function list({ unreadOnly = false, page = 1, pageSize = 20 } = {}) {
    const data = await request(`/notifications/?page=${page}&pageSize=${pageSize}${unreadOnly ? '&unread=1' : ''}`)
    setUnread(data.unread)
    return data
  }

  const markRead = async (id, read = true) => changed((await request(`/notifications/${id}/`, { method: 'PATCH', body: { read } })).unread)
  const markAllRead = async () => changed((await request('/notifications/read-all/', { method: 'POST' })).unread)
  const remove = async (id) => changed((await request(`/notifications/${id}/`, { method: 'DELETE' })).unread)

  return { useUnreadCount, useVersion, list, markRead, markAllRead, remove, refreshCount }
}

// The website's farmers and buyers.
export const notifications = createNotifications(api)

function formatters(t) {
  const number = new Intl.NumberFormat(t.locale, { maximumFractionDigits: 2 })
  const unit = (code) => (t.units[code] ?? code).toLowerCase()
  return {
    unit,
    qty: (quantity, code) => `${number.format(quantity)} ${unit(code)}`,
    money: (value) => `₹${number.format(value)}`,
    date: (iso) => new Intl.DateTimeFormat(t.locale, { day: 'numeric', month: 'short' }).format(new Date(`${iso}T00:00:00`)),
    time: (iso) => new Intl.DateTimeFormat(t.locale, { hour: 'numeric', minute: '2-digit' }).format(new Date(iso)),
  }
}

// The sentence for one notification, in the reader's language.
export function describe(item, t) {
  const write = t.notes.kinds[item.kind]
  try {
    return write ? write(item.data ?? {}, formatters(t)) : t.notes.fallback
  } catch {
    return t.notes.fallback
  }
}

// Loads one list and loads it again whenever notifications change (read, deleted, new count).
// store: `notifications` (website) or the admin panel's own.
export function useNotificationList({ unreadOnly = false, pageSize = 20 } = {}, store = notifications) {
  const version = store.useVersion()
  const [pages, setPages] = useState(1)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({ key: null, items: [], count: 0, status: 'loading' })
  const key = `${unreadOnly}|${pageSize}|${pages}|${version}|${attempt}`

  useEffect(() => {
    let live = true
    // One request for everything shown so far, so a change keeps the list as long as it was.
    store
      .list({ unreadOnly, pageSize: pageSize * pages })
      .then((data) => live && setState({ key, items: data.results, count: data.count, status: 'ready' }))
      .catch(() => live && setState((s) => ({ ...s, key, status: 'error' })))
    return () => {
      live = false
    }
  }, [key, unreadOnly, pageSize, pages, store])

  const status = state.key === key || state.status === 'ready' ? state.status : 'loading'
  return {
    ...state,
    status,
    more: state.items.length < state.count && pageSize * (pages + 1) <= 100, // the server sends at most 100 at once
    showMore: () => setPages((n) => n + 1),
    reload: () => setAttempt((n) => n + 1),
  }
}
