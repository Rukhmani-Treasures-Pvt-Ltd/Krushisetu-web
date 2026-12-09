import { useSyncExternalStore } from 'react'
import { setAccountLanguage } from './account.js'

// One site language for every page, signed in or not. It is kept in this browser,
// so logging in or out never changes it. The account keeps a copy for a new device.
const KEY = 'krushisetu.language'
const listeners = new Set()

export const siteLanguages = [
  { id: 'en', label: 'English', short: 'EN' },
  { id: 'hi', label: 'हिंदी', short: 'हिं' },
  { id: 'mr', label: 'मराठी', short: 'मरा' },
]

function subscribe(listener) {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

export const storedLanguage = () => localStorage.getItem(KEY) ?? 'en'

export function useLanguage() {
  return useSyncExternalStore(subscribe, storedLanguage)
}

export function setLanguage(id) {
  localStorage.setItem(KEY, id)
  listeners.forEach((listener) => listener())
  setAccountLanguage(id) // also saved on the account, when signed in
}

// After logging in: keep the language already chosen in this browser and save it on the account.
// Only a browser where no language was ever chosen takes the account's language instead.
export function keepLanguageOnLogIn(account) {
  const chosen = localStorage.getItem(KEY)
  setLanguage(chosen ?? account.language ?? 'en')
}
