import { useEffect, useRef } from 'react'

// A modal <dialog>: opens on mount, Escape and a click outside close it, the page behind does not scroll.
export function useModal(onClose) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    const root = document.documentElement
    root.style.overflow = 'hidden'
    return () => {
      root.style.overflow = ''
      if (dialog.open) dialog.close()
    }
  }, [])
  return {
    ref,
    onCancel: (event) => {
      event.preventDefault()
      onClose()
    },
    onClick: (event) => event.target === ref.current && onClose(),
  }
}
