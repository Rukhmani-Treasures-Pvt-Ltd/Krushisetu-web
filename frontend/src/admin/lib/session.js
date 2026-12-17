import { useMemo, useSyncExternalStore } from 'react'
import { createClient } from '../../lib/api.js'

// Admin sign-in through Django: a staff account's email and password (python manage.py
// createsuperuser). The admin panel keeps its own tokens, apart from the website's sign-in.
export const { api: adminApi, getTokens, setTokens, clearTokens, onSessionExpired } = createClient('krushisetu.admin.auth')

// The signed-in staff member as the server returned it: { id, name, email, phone, role, isSuperuser, lastLogin }.
const USER = 'krushisetu.admin.user'
const listeners = new Set()

const subscribe = (listener) => {
  listeners.add(listener)
  const onStorage = (event) => event.key === USER && listener()
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}
const notify = () => listeners.forEach((l) => l())

function storeAdmin(user) {
  if (user) localStorage.setItem(USER, JSON.stringify(user))
  else localStorage.removeItem(USER)
  notify()
}

function clearSession() {
  clearTokens()
  storeAdmin(null)
}

onSessionExpired(() => storeAdmin(null))

export function useAdmin() {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(USER))
  return useMemo(() => {
    if (!raw || !getTokens()) return null
    try {
      return JSON.parse(raw)
    } catch {
      return null
    }
  }, [raw])
}

// 'Super Admin' for superusers, 'Staff' for other staff accounts.
export const adminRoleLabel = (admin) => (admin?.isSuperuser ? 'Super Admin' : 'Staff')

// Returns an error message, or null when signed in.
export async function adminLogIn(email, password) {
  try {
    const { access, refresh, user } = await adminApi('/auth/admin/login/', { method: 'POST', auth: false, body: { email: email.trim(), password } })
    setTokens({ access, refresh })
    storeAdmin(user)
    return null
  } catch (error) {
    if (error.code === 'invalid_credentials') return 'Incorrect email or password.'
    if (error.code === 'network') return 'Could not reach the server. Check that the backend is running and try again.'
    if (error.code === 'login_locked') return 'Too many wrong passwords for this email. Try again in 15 minutes.'
    if (error.status === 429) return 'Too many sign-in attempts. Wait a minute and try again.'
    if (error.code === 'invalid') return 'Enter your email and password.'
    return 'Something went wrong on the server. Try again.'
  }
}

export async function adminLogOut() {
  const refresh = getTokens()?.refresh
  clearSession()
  if (refresh) await adminApi('/auth/logout/', { method: 'POST', auth: false, body: { refresh } }).catch(() => {})
}

// On page load: refresh the stored staff details, and sign out if the account was removed,
// deactivated or is no longer staff. A network failure keeps the current session.
export async function syncAdmin() {
  if (!getTokens()) {
    if (localStorage.getItem(USER)) storeAdmin(null)
    return
  }
  try {
    storeAdmin(await adminApi('/auth/admin/me/'))
  } catch (error) {
    if (error.status === 401 || error.status === 403) clearSession()
  }
}
