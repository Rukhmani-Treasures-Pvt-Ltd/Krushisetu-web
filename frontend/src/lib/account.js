import { useMemo, useSyncExternalStore } from 'react'
import { api, clearTokens, getTokens, onSessionExpired, setTokens } from './api.js'

// The signed-in farmer or buyer. Sign-up, login and profile details live on the Django API;
// this file keeps a copy in the browser so pages can read the account instantly.
// Features that have no API yet (photo, contact credits, unlocked contacts, saved listings)
// are still stored only in this browser, on the same account object.
// Accounts are keyed by phone number (+91XXXXXXXXXX); the session holds the signed-in number.
const ACCOUNTS = 'krushisetu.accounts'
const SESSION = 'krushisetu.session'
const listeners = new Set()

function readAccounts() {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNTS)) ?? {}
  } catch {
    return {}
  }
}

function notify() {
  listeners.forEach((listener) => listener())
}

function subscribe(listener) {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

// Watches both the session and the stored accounts, so profile edits re-render too.
const snapshot = () => `${localStorage.getItem(SESSION) ?? ''}\n${localStorage.getItem(ACCOUNTS) ?? ''}`

export function useAccount() {
  const current = useSyncExternalStore(subscribe, snapshot)
  return useMemo(() => {
    const phone = current.slice(0, current.indexOf('\n'))
    return phone ? (readAccounts()[phone] ?? null) : null
  }, [current])
}

// An account known to this browser (e.g. a listing owner's name and photo).
export function findAccount(phone) {
  return readAccounts()[phone] ?? null
}

// Saves the account copy, keeping the browser-only fields the server does not send.
function storeAccount(user) {
  const accounts = readAccounts()
  const account = { ...accounts[user.phone], ...user }
  localStorage.setItem(ACCOUNTS, JSON.stringify({ ...accounts, [user.phone]: account }))
  return account
}

function startSession({ access, refresh, user }) {
  setTokens({ access, refresh })
  const account = storeAccount(user)
  localStorage.setItem(SESSION, user.phone)
  notify()
  return account
}

function endSession() {
  clearTokens()
  localStorage.removeItem(SESSION)
  notify()
}

onSessionExpired(endSession)

// Creates the account (after the number was verified) and signs in. Throws ApiError.
export async function signUp(details) {
  return startSession(await api('/auth/signup/', { method: 'POST', body: details, auth: false }))
}

// Signs in with the tokens returned by a verified login code. Returns the account.
export function completeLogIn(tokens) {
  return startSession(tokens)
}

export function signOut() {
  const refresh = getTokens()?.refresh
  endSession()
  if (refresh) api('/auth/logout/', { method: 'POST', body: { refresh }, auth: false }).catch(() => {})
}

// Changes browser-only details of the signed-in account (photo, credits, saved listings...).
// Returns false if it could not be saved (e.g. the browser is out of space for a photo).
export function updateAccount(patch) {
  const phone = localStorage.getItem(SESSION)
  const account = phone && findAccount(phone)
  if (!account) return false
  try {
    storeAccount({ ...account, ...patch })
    notify()
    return true
  } catch {
    return false
  }
}

// Saves name, place or language on the server, then updates the copy. Throws ApiError.
export async function saveProfile(details) {
  const user = await api('/auth/me/', { method: 'PATCH', body: details })
  updateAccount(user)
  return user
}

// Keeps the signed-in account's language in step with the site language (no-op when signed out).
export function setAccountLanguage(language) {
  const phone = localStorage.getItem(SESSION)
  const account = phone && findAccount(phone)
  if (!account || account.language === language) return
  updateAccount({ language })
  saveProfile({ language }).catch(() => {}) // the next change or sign-in will try again
}

// On page load: refresh the copy from the server, and drop sessions that have no tokens
// (accounts made before the API existed, which only lived in this browser).
export async function syncAccount() {
  if (!localStorage.getItem(SESSION)) return
  if (!getTokens()) return endSession()
  try {
    updateAccount(await api('/auth/me/'))
  } catch {
    // Offline or server down: keep the copy. An expired session was already ended by api().
  }
}
