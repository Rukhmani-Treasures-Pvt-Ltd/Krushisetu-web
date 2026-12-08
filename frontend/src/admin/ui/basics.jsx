import { ChevronRight, Inbox } from 'lucide-react'
import { Link } from 'react-router'
import { initials } from '../lib/format.js'
import { hash } from '../lib/random.js'
import { buttonClass } from './styles.js'

export function Button({ variant, size, icon: Icon, className = '', children, type = 'button', ...props }) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} {...props}>
      {Icon && <Icon className="size-4" aria-hidden="true" />}
      {children}
    </button>
  )
}

export function LinkButton({ variant, size, icon: Icon, className = '', children, ...props }) {
  return (
    <Link className={buttonClass(variant, size, className)} {...props}>
      {Icon && <Icon className="size-4" aria-hidden="true" />}
      {children}
    </Link>
  )
}

export function Card({ title, subtitle, action, children, className = '', bodyClass = 'p-5', as: Tag = 'section' }) {
  return (
    <Tag className={`min-w-0 rounded-xl border border-gray-200 bg-white shadow-[0_1px_2px_rgba(16,24,16,0.04)] ${className}`}>
      {(title || action) && (
        <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-bold text-gray-900">{title}</h2>}
            {subtitle && <p className="text-xs text-gray-500">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </Tag>
  )
}

export function PageHeader({ title, subtitle, crumbs, actions, children }) {
  return (
    <div className="mb-5">
      {crumbs && (
        <nav aria-label="Breadcrumb" className="mb-1 flex flex-wrap items-center gap-1 text-xs text-gray-500">
          {crumbs.map(([label, to], i) => (
            <span key={label} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="size-3" aria-hidden="true" />}
              {to ? (
                <Link to={to} className="hover:text-green-700 hover:underline">
                  {label}
                </Link>
              ) : (
                <span aria-current="page" className="text-gray-700">
                  {label}
                </span>
              )}
            </span>
          ))}
        </nav>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-gray-900">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-gray-500">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  )
}

const avatarTones = ['bg-green-100 text-green-800', 'bg-blue-100 text-blue-800', 'bg-amber-100 text-amber-800', 'bg-violet-100 text-violet-800', 'bg-rose-100 text-rose-800', 'bg-teal-100 text-teal-800']

export function Avatar({ name = '', photo, size = 'size-9 text-xs', square = false }) {
  const shape = square ? 'rounded-lg' : 'rounded-full'
  if (photo) return <img src={photo} alt="" className={`${size} ${shape} shrink-0 object-cover`} />
  return (
    <span className={`${size} ${shape} grid shrink-0 place-items-center font-bold ${avatarTones[hash(name) % avatarTones.length]}`} aria-hidden="true">
      {initials(name)}
    </span>
  )
}

export function Empty({ title = 'Nothing here yet', text, icon: Icon = Inbox, action }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <Icon className="size-10 text-gray-300" strokeWidth={1.5} aria-hidden="true" />
      <p className="mt-3 font-semibold text-gray-800">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-gray-500">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

// Label/value pairs, e.g. on detail pages.
export function InfoList({ items, columns = 1 }) {
  return (
    <dl className={`grid gap-x-6 gap-y-2.5 text-sm ${columns === 2 ? 'sm:grid-cols-2' : ''}`}>
      {items.filter(Boolean).map(([label, value]) => (
        <div key={label} className="flex min-w-0 justify-between gap-3">
          <dt className="shrink-0 text-gray-500">{label}</dt>
          <dd className="min-w-0 truncate text-right font-medium text-gray-900">{value || '—'}</dd>
        </div>
      ))}
    </dl>
  )
}

// "▲ +12.4% vs last week" under a big number.
export function ChangeLine({ value, label }) {
  if (value == null || !Number.isFinite(value)) return null
  return (
    <p className="mb-2 text-xs">
      <span className={`font-semibold ${value >= 0 ? 'text-green-700' : 'text-red-600'}`}>
        {value >= 0 ? '▲ +' : '▼ '}
        {value.toFixed(1)}%
      </span>{' '}
      <span className="text-gray-500">{label}</span>
    </p>
  )
}
