import { useSyncExternalStore } from 'react'
import { getDb, indexOf, useDb } from './db.js'

// Admin sign-in for the front-end preview. Every active staff member can sign in with the
// demo password. This is replaced by Django authentication when the API is connected.
const KEY = 'krushisetu.admin.session'
export const DEMO_PASSWORD = 'admin123'
const listeners = new Set()

const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const notify = () => listeners.forEach((l) => l())

export function useAdmin() {
  const id = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY))
  const db = useDb()
  const staff = id ? indexOf(db.staff).get(id) : null
  return staff?.status === 'active' ? staff : null
}

export function adminLogIn(email, password) {
  const staff = getDb().staff.find((s) => s.email.toLowerCase() === email.trim().toLowerCase())
  if (!staff || password !== DEMO_PASSWORD) return 'Incorrect email or password.'
  if (staff.status !== 'active') return 'This staff account is inactive.'
  localStorage.setItem(KEY, staff.id)
  notify()
  return null
}

export function adminLogOut() {
  localStorage.removeItem(KEY)
  notify()
}
