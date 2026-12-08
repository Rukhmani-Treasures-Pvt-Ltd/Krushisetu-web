import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, X } from 'lucide-react'
import { Link } from 'react-router'
import { settleConfirm, useConfirmRequest } from '../lib/confirm.js'
import { dismiss, useToasts } from '../lib/toast.js'
import { Button } from './basics.jsx'

// A centred dialog using the native <dialog> (focus trap and Esc for free).
export function Modal({ open, onClose, title, children, footer, size = 'max-w-lg' }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => event.target === ref.current && onClose()}
      className={`m-auto w-[calc(100%-2rem)] ${size} rounded-2xl bg-white p-0 text-gray-900 shadow-2xl backdrop:bg-black/40`}
    >
      {open && (
        <div className="flex max-h-[85svh] flex-col">
          <header className="flex items-center justify-between gap-3 border-b border-gray-100 px-5 py-4">
            <h2 className="text-base font-bold">{title}</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-lg text-gray-500 hover:bg-gray-100">
              <X className="size-4" aria-hidden="true" />
            </button>
          </header>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
          {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-gray-100 px-5 py-3">{footer}</footer>}
        </div>
      )}
    </dialog>
  )
}

// "Are you sure?" with an optional reason box (e.g. why a listing is rejected).
export function ConfirmDialog({ open, title, text, confirmLabel = 'Confirm', danger, reason, onConfirm, onClose }) {
  const [value, setValue] = useState('')
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            disabled={reason && !value.trim()}
            onClick={() => {
              onConfirm(value.trim())
              setValue('')
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex gap-3">
        {danger && <AlertTriangle className="mt-0.5 size-5 shrink-0 text-red-600" aria-hidden="true" />}
        <p className="text-sm text-gray-600">{text}</p>
      </div>
      {reason && (
        <label className="mt-4 block text-xs font-semibold text-gray-700">
          {reason}
          <textarea
            value={value}
            onChange={(e) => setValue(e.target.value)}
            rows={3}
            className="mt-1.5 w-full rounded-lg border border-gray-300 p-2 text-sm font-normal focus:border-green-600 focus:ring-2 focus:ring-green-600/20 focus:outline-none"
          />
        </label>
      )}
    </Modal>
  )
}

// A small menu that opens under its button. items: [{ label, icon, onClick | to, danger, divider }]
export function Menu({ label, trigger, items, align = 'right', className = '', triggerClass }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (event) => {
      if (event.type === 'keydown' ? event.key === 'Escape' : !ref.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])
  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={typeof trigger === 'string' ? undefined : label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={triggerClass ?? (typeof trigger === 'string' ? 'inline-flex h-10 items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-800 hover:bg-gray-50' : 'grid size-8 place-items-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900')}
      >
        {trigger}
      </button>
      {open && (
        <div role="menu" className={`absolute top-full z-30 mt-1 min-w-48 rounded-xl border border-gray-200 bg-white p-1 shadow-lg ${align === 'right' ? 'right-0' : 'left-0'}`}>
          {items.filter(Boolean).map((item, i) => {
            if (item.divider) return <hr key={`d${i}`} className="my-1 border-gray-100" />
            const Icon = item.icon
            const cls = `flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm whitespace-nowrap ${item.danger ? 'text-red-600 hover:bg-red-50' : 'text-gray-700 hover:bg-gray-100'}`
            const content = (
              <>
                {Icon && <Icon className="size-4" aria-hidden="true" />}
                {item.label}
              </>
            )
            return item.to ? (
              <Link key={item.label} role="menuitem" to={item.to} className={cls} onClick={() => setOpen(false)}>
                {content}
              </Link>
            ) : (
              <button
                key={item.label}
                role="menuitem"
                type="button"
                className={cls}
                onClick={() => {
                  setOpen(false)
                  item.onClick()
                }}
              >
                {content}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

// Shows whatever confirmAction() asked for. Mounted once in the layout.
export function ConfirmHost() {
  const request = useConfirmRequest()
  return (
    <ConfirmDialog
      key={request?.title}
      open={Boolean(request)}
      title={request?.title ?? ''}
      text={request?.text}
      danger={request?.danger}
      reason={request?.reason}
      confirmLabel={request?.confirmLabel}
      onConfirm={(value) => settleConfirm(value)}
      onClose={() => settleConfirm(false)}
    />
  )
}

export function Toaster() {
  const toasts = useToasts()
  return (
    <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col items-end gap-2">
      {toasts.map((t) => (
        <div key={t.id} className="pointer-events-auto flex animate-fade-up items-center gap-2 rounded-xl bg-gray-900 py-2.5 pr-2 pl-3.5 text-sm text-white shadow-lg">
          {t.tone === 'error' ? <AlertTriangle className="size-4 text-red-300" aria-hidden="true" /> : <CheckCircle2 className="size-4 text-green-300" aria-hidden="true" />}
          {t.message}
          <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss" className="grid size-6 place-items-center rounded text-white/60 hover:text-white">
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  )
}
