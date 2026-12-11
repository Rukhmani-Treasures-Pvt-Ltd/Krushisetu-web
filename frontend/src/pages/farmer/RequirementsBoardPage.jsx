import { useDeferredValue, useState } from 'react'
import { ClipboardList, Search } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { BackLink, LoadState, RequirementCard } from '../../components/RequirementParts.jsx'
import { sellCategories } from '../../data/sellOptions.js'
import { useT } from '../../lib/i18n.js'
import { panel, rupees, useApiData } from '../../lib/requirements.js'

// /requirements for farmers: open buyer requirements (their crops and district first) and their own offers.
function RequirementsBoardPage() {
  const t = useT()
  const text = t.req.board
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'mine' ? 'mine' : 'open'
  const category = params.get('category') ?? ''
  const [search, setSearch] = useState('')
  const q = useDeferredValue(search.trim())

  const query = new URLSearchParams()
  if (category) query.set('category', category)
  if (q.length >= 2) query.set('q', q)
  const open = useApiData(tab === 'open' ? `/requirements/?${query}` : null)
  const mine = useApiData(tab === 'mine' ? '/requirements/offers/' : null)
  const current = tab === 'open' ? open : mine

  const setParam = (key, value) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const tabClass = (selected) =>
    `flex-1 rounded-full px-4 py-2 text-sm font-semibold transition ${selected ? 'bg-white text-primary shadow-sm' : 'text-muted hover:text-foreground'}`

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8faf8]">
      <div className="mx-auto max-w-3xl px-4 py-8 md:py-10">
        <BackLink to="/" label={t.nav.home} />
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-foreground">{text.title}</h1>
        <p className="mt-1 max-w-lg text-muted">{text.text}</p>

        <div role="tablist" className="mt-6 flex max-w-sm gap-1 rounded-full bg-primary-soft/60 p-1">
          <button type="button" role="tab" aria-selected={tab === 'open'} onClick={() => setParam('tab', '')} className={tabClass(tab === 'open')}>
            {text.tabOpen}
          </button>
          <button type="button" role="tab" aria-selected={tab === 'mine'} onClick={() => setParam('tab', 'mine')} className={tabClass(tab === 'mine')}>
            {text.tabMine}
          </button>
        </div>

        {tab === 'open' && (
          <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_14rem]">
            <label className="relative">
              <span className="sr-only">{text.search}</span>
              <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={text.search}
                className="h-12 w-full rounded-full border-2 border-card-line bg-white pr-4 pl-11 text-foreground outline-none transition placeholder:text-muted focus:border-primary"
              />
            </label>
            <label>
              <span className="sr-only">{t.req.form.category}</span>
              <select
                value={category}
                onChange={(event) => setParam('category', event.target.value)}
                className="h-12 w-full rounded-full border-2 border-card-line bg-white px-4 text-foreground outline-none focus:border-primary"
              >
                <option value="">{text.allCrops}</option>
                {sellCategories.map(({ id }) => (
                  <option key={id} value={id}>
                    {t.categories[id]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        <div className="mt-6">
          {current.status !== 'ready' ? (
            <LoadState t={t} status={current.status} onRetry={current.reload} />
          ) : current.data.length === 0 ? (
            <div className={`py-12 text-center ${panel}`}>
              <ClipboardList className="mx-auto size-12 text-muted" strokeWidth={1.5} aria-hidden="true" />
              <p className="mt-4 text-muted">{tab === 'open' ? text.empty : text.emptyMine}</p>
            </div>
          ) : (
            <ul className="stagger space-y-4">
              {current.data.map((requirement) => (
                <RequirementCard
                  key={requirement.id}
                  t={t}
                  requirement={requirement}
                  to={`/requirements/${requirement.id}`}
                  showBuyer
                  extra={
                    requirement.myOffer && (
                      <p
                        className={`rounded-2xl px-3 py-2 text-sm font-medium ${requirement.myOffer.status === 'active' ? 'bg-primary-soft text-primary-dark' : 'bg-slate-100 text-slate-600'}`}
                      >
                        {requirement.myOffer.status === 'active'
                          ? text.yourOffer(`${rupees(requirement.myOffer.price)}/${t.units[requirement.unit]}`)
                          : text.withdrawn}
                      </p>
                    )
                  }
                />
              ))}
            </ul>
          )}
        </div>
      </div>
    </main>
  )
}

export default RequirementsBoardPage
