import { useEffect, useState } from 'react'
import { BarChart3, CircleAlert, LoaderCircle, X, Zap } from 'lucide-react'
import { boostDay } from '../lib/boost.js'
import { fetchBoostReport } from '../lib/cropListings.js'
import { useT } from '../lib/i18n.js'
import { useModal } from '../lib/modal.js'

// One boost: dates, plan, shown · opened (click rate), average place · unlocks, views.
function RunCard({ t, run }) {
  const text = t.boost.reportDialog
  return (
    <li className={`rounded-2xl p-3 text-sm ${run.running ? 'bg-amber-50 ring-1 ring-amber-200' : 'bg-[#f6f8f7]'}`}>
      <p className="flex items-center justify-between gap-2 text-xs text-muted">
        <span>
          {boostDay(run.startedAt, t.locale)} – {boostDay(run.endsAt, t.locale)}
        </span>
        {run.running && (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 font-semibold text-white">
            <Zap className="size-3 fill-current" aria-hidden="true" />
            {text.running}
          </span>
        )}
      </p>
      <p className="mt-1 font-semibold text-foreground">{text.plan(t.boost.plans[run.plan]?.name ?? run.plan, run.hoursPaid)}</p>
      <p className="mt-1 text-foreground">{t.boost.report(run)}</p>
      <p className="text-foreground">{t.boost.places(run)}</p>
      <p className="text-xs text-muted">{text.views(run.views)}</p>
    </li>
  )
}

// Algorithm 4: every boost of one listing (running and past) with times shown, opened (click rate),
// average place on Best match pages, views and numbers unlocked.
function BoostReportDialog({ listing, title, onClose }) {
  const t = useT()
  const text = t.boost.reportDialog
  const modal = useModal(onClose)
  const [result, setResult] = useState({ status: 'loading', data: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    fetchBoostReport(listing.id)
      .then((data) => current && setResult({ status: 'ready', data }))
      .catch(() => current && setResult({ status: 'error', data: null }))
    return () => {
      current = false
    }
  }, [listing.id, attempt])

  function retry() {
    setResult({ status: 'loading', data: null })
    setAttempt((n) => n + 1)
  }

  const data = result.data
  const empty = data && !data.current && data.history.length === 0
  const lowClicks = data?.tips.find((tip) => tip.code === 'low_clicks')

  return (
    <dialog
      {...modal}
      aria-labelledby="boost-report-title"
      className="m-auto w-[calc(100%-1.5rem)] max-w-md animate-[fade-up_0.25s_ease-out] rounded-[32px] bg-white p-0 text-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    >
      <div className="relative p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label={t.listing.close}
          className="absolute top-3 right-3 grid size-10 place-items-center rounded-full text-muted transition hover:bg-[#f3f5f3] hover:text-foreground"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
        <span className="grid size-12 place-items-center rounded-full bg-amber-100 text-amber-600">
          <BarChart3 className="size-6" aria-hidden="true" />
        </span>
        <h2 id="boost-report-title" className="mt-4 pr-8 text-xl font-bold tracking-tight">
          {text.title}
        </h2>
        <p className="mt-0.5 text-sm font-medium text-foreground">{title}</p>
        <p className="mt-2 text-xs text-muted">{text.intro}</p>

        <div className="mt-5 max-h-[55svh] overflow-y-auto">
          {result.status === 'loading' ? (
            <p role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-muted">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              {text.loading}
            </p>
          ) : result.status === 'error' ? (
            <div role="alert" className="py-6 text-center text-sm text-muted">
              <p>{text.error}</p>
              <button type="button" onClick={retry} className="mt-3 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white">
                {t.listing.retry}
              </button>
            </div>
          ) : empty ? (
            <p className="py-8 text-center text-sm text-muted">{text.empty}</p>
          ) : (
            <>
              {lowClicks && (
                <p className="mb-3 flex gap-1.5 rounded-2xl bg-amber-50 p-3 text-xs text-amber-900">
                  <CircleAlert className="size-4 shrink-0 text-amber-600" aria-hidden="true" />
                  {t.boost.lowClicks(lowClicks.clickRate)}
                </p>
              )}
              {data.current && (
                <ul>
                  <RunCard t={t} run={data.current} />
                </ul>
              )}
              {data.history.length > 0 && (
                <>
                  <h3 className={`text-sm font-semibold text-foreground ${data.current ? 'mt-4' : ''}`}>{text.past}</h3>
                  <ul className="mt-2 space-y-3">
                    {data.history.map((run) => (
                      <RunCard key={run.startedAt} t={t} run={run} />
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </dialog>
  )
}

export default BoostReportDialog
