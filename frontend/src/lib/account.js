import { useSyncExternalStore } from 'react'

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

export function useAccount() {
  const phone = useSyncExternalStore(subscribe, () => localStorage.getItem(SESSION))
  return phone ? (readAccounts()[phone] ?? null) : null
}

export function findAccount(phone) {
  return readAccounts()[phone] ?? null
}

export function saveAccount(account) {
  localStorage.setItem(ACCOUNTS, JSON.stringify({ ...readAccounts(), [account.phone]: account }))
  localStorage.setItem(SESSION, account.phone)
  notify()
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
