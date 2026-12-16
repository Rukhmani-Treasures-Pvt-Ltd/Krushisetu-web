import { LoaderCircle } from 'lucide-react'

const tones = {
  open: 'bg-amber-50 text-amber-700 ring-amber-200',
  in_progress: 'bg-blue-50 text-blue-700 ring-blue-200',
  resolved: 'bg-primary-soft text-primary ring-primary/20',
  closed: 'bg-slate-100 text-slate-600 ring-slate-200',
}

export function TicketStatus({ t, status }) {
  return <span className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${tones[status] ?? tones.closed}`}>{t.support.status[status] ?? status}</span>
}

export function SendButton({ busy, icon: Icon, children, className = '', ...props }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className={`flex items-center justify-center gap-2 rounded-full bg-primary font-semibold text-white shadow-lg shadow-primary/20 transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-primary/50 disabled:shadow-none ${className}`}
      {...props}
    >
      {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Icon className="size-4" aria-hidden="true" />}
      {children}
    </button>
  )
}
