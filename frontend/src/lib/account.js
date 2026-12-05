import { useMemo, useSyncExternalStore } from 'react'

// Front-end only: accounts live in this browser until a backend exists.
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

export function findAccount(phone) {
  return readAccounts()[phone] ?? null
}

export function saveAccount(account) {
  localStorage.setItem(ACCOUNTS, JSON.stringify({ ...readAccounts(), [account.phone]: account }))
  localStorage.setItem(SESSION, account.phone)
  notify()
}

// Changes details of the signed-in account. Returns false if it could not be saved
// (e.g. the browser is out of space for a photo).
export function updateAccount(patch) {
  const phone = localStorage.getItem(SESSION)
  const account = phone && findAccount(phone)
  if (!account) return false
  try {
    saveAccount({ ...account, ...patch })
    return true
  } catch {
    return false
  }
}

export function logIn(phone) {
  if (!findAccount(phone)) return false
  localStorage.setItem(SESSION, phone)
  notify()
  return true
}

export function signOut() {
  localStorage.removeItem(SESSION)
  notify()
}
