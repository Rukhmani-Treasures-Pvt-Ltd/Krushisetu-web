import { useSyncExternalStore } from 'react'

// One "Are you sure?" dialog for the whole panel:
//   const reason = await confirmAction({ title, text, danger, reason: 'Why?' })
// Resolves to the typed reason ('' when none was asked) or false when cancelled.
let current = null
const listeners = new Set()
const emit = () => listeners.forEach((l) => l())

export function confirmAction(options) {
  current?.resolve(false)
  return new Promise((resolve) => {
    current = { ...options, resolve }
    emit()
  })
}

export function settleConfirm(value) {
  current?.resolve(value)
  current = null
  emit()
}

export function useConfirmRequest() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
}
