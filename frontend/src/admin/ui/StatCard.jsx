import { ArrowDown, ArrowUp } from 'lucide-react'
import { Link } from 'react-router'

const tones = {
  green: 'bg-green-100 text-green-700',
  blue: 'bg-blue-100 text-blue-700',
  amber: 'bg-amber-100 text-amber-700',
  red: 'bg-red-100 text-red-600',
  violet: 'bg-violet-100 text-violet-700',
  teal: 'bg-teal-100 text-teal-700',
  orange: 'bg-orange-100 text-orange-700',
}

// A headline number. delta is a % change; `upIsBad` flips its colour (e.g. failed payments).
export function StatCard({ label, value, icon: Icon, tone = 'green', delta, deltaLabel = 'vs previous period', upIsBad, to, hint }) {
  const hasDelta = delta != null && Number.isFinite(delta)
  const up = delta >= 0
  const good = up !== Boolean(upIsBad)
  const body = (
    <>
      {Icon && (
        <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${tones[tone]}`}>
          <Icon className="size-5" aria-hidden="true" />
        </span>
      )}
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-gray-500">{label}</p>
        <p className="mt-0.5 text-2xl leading-tight font-bold text-gray-900">{value}</p>
        {hasDelta && (
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1 text-xs">
            <span className={`inline-flex items-center font-semibold ${good ? 'text-green-700' : 'text-red-600'}`}>
              {up ? <ArrowUp className="size-3" aria-hidden="true" /> : <ArrowDown className="size-3" aria-hidden="true" />}
              {up ? '+' : ''}
              {delta.toFixed(1)}%
            </span>
            <span className="text-gray-500">{deltaLabel}</span>
          </p>
        )}
        {hint && <p className="mt-0.5 text-xs text-gray-500">{hint}</p>}
      </div>
    </>
  )
  const cls = 'flex min-w-0 items-center gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-[0_1px_2px_rgba(16,24,16,0.04)]'
  return to ? (
    <Link to={to} className={`${cls} transition hover:border-green-600 hover:shadow-md`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

export function StatGrid({ children, className = 'sm:grid-cols-2 lg:grid-cols-4' }) {
  return <div className={`mb-5 grid gap-3 ${className}`}>{children}</div>
}
