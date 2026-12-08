import { useSyncExternalStore } from 'react'

// Short confirmation messages ("Saved", "Listing approved") shown at the bottom right.
let toasts = []
const listeners = new Set()
const emit = () => listeners.forEach((l) => l())

export function toast(message, tone = 'success') {
  const id = Math.random().toString(36).slice(2)
  toasts = [...toasts, { id, message, tone }]
  emit()
  setTimeout(() => dismiss(id), 3500)
}

export function dismiss(id) {
  toasts = toasts.filter((t) => t.id !== id)
  emit()
}

export function useToasts() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => toasts,
  )
}
