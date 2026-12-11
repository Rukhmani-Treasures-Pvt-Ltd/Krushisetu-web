import { ArrowLeft, CalendarDays, ChevronRight, IndianRupee, LoaderCircle, MapPin, MessageSquareText, Package, Users } from 'lucide-react'
import { Link } from 'react-router'
import { amount, daysUntil, formatDay, panel, place, requirementTitle, rupees } from '../lib/requirements.js'

const badgeColors = {
  open: 'bg-primary-soft text-primary',
  expired: 'bg-amber-50 text-amber-700',
  closed: 'bg-slate-100 text-slate-600',
  hidden: 'bg-red-50 text-red-700',
}

export function StatusBadge({ t, status }) {
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${badgeColors[status] ?? badgeColors.closed}`}>{t.req.status[status] ?? status}</span>
}

// Initial or photo, name and area of the other side (never a phone number).
export function PersonLine({ t, person, children }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      {person.photo ? (
        <img src={person.photo} alt="" className="size-11 shrink-0 rounded-full object-cover" />
      ) : (
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-soft font-bold text-primary" aria-hidden="true">
          {person.name?.[0] ?? '?'}
        </span>
      )}
      <span className="min-w-0">
        <span className="block truncate font-semibold text-foreground">{person.name}</span>
        {place(t, person) && (
          <span className="flex items-center gap-1 text-xs text-muted">
            <MapPin className="size-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{place(t, person)}</span>
          </span>
        )}
        {children}
      </span>
    </div>
  )
}

function Due({ t, requirement }) {
  const left = daysUntil(requirement.neededBy)
  return (
    <span className="flex items-center gap-1.5">
      <CalendarDays className="size-4 shrink-0 text-muted" aria-hidden="true" />
      {t.req.neededBy(formatDay(requirement.neededBy, t.locale))}
      {requirement.status === 'open' && <span className="font-medium text-amber-700"> · {t.req.daysLeft(left)}</span>}
    </span>
  )
}

// One requirement in a list. `extra` adds a line (e.g. the farmer's own offer).
export function RequirementCard({ t, requirement, to, showBuyer = false, extra }) {
  return (
    <li>
      <Link to={to} className={`group flex animate-fade-up flex-col gap-3 transition hover:-translate-y-0.5 hover:shadow-md ${panel}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-muted">{t.categories[requirement.category]}</p>
            <h3 className="truncate text-lg font-semibold tracking-tight text-foreground">{requirementTitle(t, requirement)}</h3>
          </div>
          <StatusBadge t={t} status={requirement.status} />
        </div>
        <div className="grid gap-1.5 text-sm text-foreground sm:grid-cols-2">
          <span className="flex items-center gap-1.5">
            <Package className="size-4 shrink-0 text-muted" aria-hidden="true" />
            {amount(t, requirement.quantity, requirement.unit)}
          </span>
          <span className="flex items-center gap-1.5">
            <IndianRupee className="size-4 shrink-0 text-muted" aria-hidden="true" />
            {requirement.price ? `${rupees(requirement.price)}/${t.units[requirement.unit]}` : t.req.priceOpen}
          </span>
          <Due t={t} requirement={requirement} />
          <span className="flex items-center gap-1.5">
            <MapPin className="size-4 shrink-0 text-muted" aria-hidden="true" />
            {place(t, requirement)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-card-line pt-3 text-sm">
          {showBuyer ? <PersonLine t={t} person={requirement.buyer} /> : <span />}
          <span className="flex shrink-0 items-center gap-1 font-medium text-primary">
            <Users className="size-4" aria-hidden="true" />
            {t.req.offers(requirement.offerCount)}
            <ChevronRight className="size-4 transition group-hover:translate-x-0.5" aria-hidden="true" />
          </span>
        </div>
        {extra}
      </Link>
    </li>
  )
}

// The full details at the top of a requirement page.
export function RequirementSummary({ t, requirement, children }) {
  return (
    <section className={panel}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted">{t.categories[requirement.category]}</p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{requirementTitle(t, requirement)}</h1>
        </div>
        <StatusBadge t={t} status={requirement.status} />
      </div>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div className="rounded-2xl bg-[#f6f8f6] p-3">
          <dt className="text-xs text-muted">{t.req.form.quantity}</dt>
          <dd className="text-lg font-bold text-foreground">{amount(t, requirement.quantity, requirement.unit)}</dd>
        </div>
        <div className="rounded-2xl bg-[#f6f8f6] p-3">
          <dt className="text-xs text-muted">{t.req.expected}</dt>
          <dd className="text-lg font-bold text-primary-dark">
            {requirement.price ? `${rupees(requirement.price)}/${t.units[requirement.unit]}` : <span className="text-base font-medium text-muted">{t.req.priceOpen}</span>}
          </dd>
        </div>
      </dl>
      <div className="mt-4 space-y-2 text-sm text-foreground">
        <Due t={t} requirement={requirement} />
        <p className="flex items-center gap-1.5">
          <MapPin className="size-4 shrink-0 text-muted" aria-hidden="true" />
          {place(t, requirement)}
        </p>
        {requirement.note && (
          <p className="flex gap-1.5">
            <MessageSquareText className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
            <span className="whitespace-pre-line">{requirement.note}</span>
          </p>
        )}
      </div>
      {children}
    </section>
  )
}

export function BackLink({ to, label }) {
  return (
    <Link to={to} className="group inline-flex items-center gap-2 text-sm text-muted transition hover:text-foreground">
      <ArrowLeft className="size-4 transition group-hover:-translate-x-1" aria-hidden="true" />
      {label}
    </Link>
  )
}

// Loading, or a load error with Try again.
export function LoadState({ t, status, onRetry, notFound }) {
  if (status === 'loading')
    return (
      <p role="status" className="flex items-center justify-center gap-2 py-14 text-muted">
        <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
        {t.req.loading}
      </p>
    )
  return (
    <div role="alert" className={`text-center text-muted ${panel}`}>
      <p>{notFound ? t.req.notFound : t.req.loadError}</p>
      {!notFound && (
        <button type="button" onClick={onRetry} className="mt-4 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white">
          {t.req.retry}
        </button>
      )}
    </div>
  )
}
