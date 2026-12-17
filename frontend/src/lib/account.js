import { useMemo, useSyncExternalStore } from 'react'
import { api, clearTokens, getTokens, onSessionExpired, setTokens } from './api.js'
import { uploadName } from './images.js'

// The signed-in farmer or buyer. Everything lives on the Django API (/api/auth/me/, including the
// profile photo and contact credits); this file keeps a copy in the browser so pages can read the
// account instantly.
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

// Only farmers and buyers use the website; staff accounts sign in to the admin panel.
const APP_ROLES = ['farmer', 'buyer']

export function useAccount() {
  const current = useSyncExternalStore(subscribe, snapshot)
  return useMemo(() => {
    const phone = current.slice(0, current.indexOf('\n'))
    const account = phone ? readAccounts()[phone] : null
    return APP_ROLES.includes(account?.role) ? account : null
  }, [current])
}

// An account stored in this browser.
function findAccount(phone) {
  return readAccounts()[phone] ?? null
}

// Fields that used to be kept only in this browser, before they moved to the server.
const OLD_FIELDS = ['contacts', 'saved']

// Saves the copy of the signed-in account. Only that one is kept: copies of other accounts that
// were used on this device (a shared phone) are dropped.
function storeAccount(user) {
  const account = { ...findAccount(user.phone), ...user }
  for (const field of OLD_FIELDS) delete account[field]
  localStorage.setItem(ACCOUNTS, JSON.stringify({ [user.phone]: account }))
  return account
}

function startSession({ access, refresh, user }) {
  setTokens({ access, refresh })
  const account = storeAccount(user)
  localStorage.setItem(SESSION, user.phone)
  notify()
  return account
}

// Signs out on this device and removes the copy of the account (number, name, place), so the
// next person using the phone cannot read it.
function endSession() {
  clearTokens()
  localStorage.removeItem(SESSION)
  localStorage.removeItem(ACCOUNTS)
  notify()
}

onSessionExpired(endSession)

// Creates the account (after the number was verified) and signs in. Throws ApiError.
export async function signUp(details) {
  return startSession(await api('/auth/signup/', { method: 'POST', body: details, auth: false }))
}

// Checks a Google ID token with the server. Resolves to the tokens ({ access, refresh, user }) when
// this Google account is linked (pass them to completeLogIn), else to { googleToken, email, name }:
// the mobile number must be verified once (pages/auth/GoogleLinkPage.jsx). Throws ApiError.
export async function signInWithGoogle(credential) {
  return api('/auth/google/', { method: 'POST', body: { credential }, auth: false })
}

// Links a Google account to the signed-in account, or unlinks it. Throws ApiError.
export async function linkGoogle(credential) {
  updateAccount(await api('/auth/me/google/', { method: 'POST', body: { credential } }))
}

export async function unlinkGoogle() {
  updateAccount(await api('/auth/me/google/', { method: 'DELETE' }))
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

// Updates the copy of the signed-in account (after the server changed it). Returns false if it failed.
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

// Uploads a new profile photo (the server saves it as WebP). Throws ApiError.
export async function saveProfilePhoto(blob) {
  const form = new FormData()
  form.append('photo', blob, uploadName(blob, 'photo'))
  updateAccount(await api('/auth/me/photo/', { method: 'PUT', body: form }))
}

export async function removeProfilePhoto() {
  updateAccount(await api('/auth/me/photo/', { method: 'DELETE' }))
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
    const user = await api('/auth/me/')
    // E.g. the account was made staff in Django admin: it no longer signs in to the website.
    if (!APP_ROLES.includes(user.role)) return signOut()
    updateAccount(user)
  } catch {
    // Offline or server down: keep the copy. An expired session was already ended by api().
  }
}
