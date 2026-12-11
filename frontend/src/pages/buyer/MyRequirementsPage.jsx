import { ClipboardList, Plus } from 'lucide-react'
import { Link } from 'react-router'
import { BackLink, LoadState, RequirementCard } from '../../components/RequirementParts.jsx'
import { useT } from '../../lib/i18n.js'
import { panel, useApiData } from '../../lib/requirements.js'

const MAX_OPEN = 10 // MAX_OPEN_REQUIREMENTS on the server

// The buyer's requirements, open ones first.
function MyRequirementsPage() {
  const t = useT()
  const text = t.req.mine
  const { status, data, reload } = useApiData('/requirements/mine/')
  const order = { open: 0, expired: 1, closed: 2, hidden: 3 }
  const rows = [...(data ?? [])].sort((a, b) => order[a.status] - order[b.status])

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8faf8]">
      <div className="mx-auto max-w-3xl px-4 py-8 md:py-10">
        <BackLink to="/" label={t.nav.home} />
        <div className="mt-4 mb-6 flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-md">
            <h1 className="text-3xl font-bold tracking-tight text-foreground">{text.title}</h1>
            <p className="mt-1 text-muted">{text.text}</p>
          </div>
          <Link
            to="/requirements/new"
            className="shine flex h-12 items-center gap-2 rounded-full bg-primary px-6 font-semibold text-white shadow-lg shadow-primary/20 transition hover:bg-primary/90"
          >
            <Plus className="size-5" aria-hidden="true" />
            {text.post}
          </Link>
        </div>

        {status !== 'ready' ? (
          <LoadState t={t} status={status} onRetry={reload} />
        ) : rows.length === 0 ? (
          <div className={`animate-fade-up py-12 text-center ${panel}`}>
            <ClipboardList className="mx-auto size-12 text-muted" strokeWidth={1.5} aria-hidden="true" />
            <p className="mt-4 text-xl font-medium text-foreground">{text.empty}</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{text.emptyText}</p>
          </div>
        ) : (
          <>
            <ul className="stagger space-y-4">
              {rows.map((requirement) => (
                <RequirementCard key={requirement.id} t={t} requirement={requirement} to={`/requirements/${requirement.id}`} />
              ))}
            </ul>
            <p className="mt-6 text-center text-xs text-muted">{text.limit(MAX_OPEN)}</p>
          </>
        )}
      </div>
    </main>
  )
}

export default MyRequirementsPage
