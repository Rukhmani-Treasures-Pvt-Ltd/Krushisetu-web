import { useEffect, useRef, useState } from 'react'
import { ArrowUpDown, ChevronDown, Clock, Grid3x3, IndianRupee, List, Search, SearchX, SlidersHorizontal, Sparkles } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import CropCard from '../components/CropCard.jsx'
import Reveal from '../components/Reveal.jsx'
import SuggestInput from '../components/SuggestInput.jsx'
import { categories } from '../data/categories.js'
import { useAccount } from '../lib/account.js'
import { useCategoryCounts } from '../lib/cropListings.js'
import { useT } from '../lib/i18n.js'
import { useListingSearch } from '../lib/listingSearch.js'
import { rememberReturnTo } from '../lib/returnTo.js'

// The server sorts (prices compared per quintal); boosted listings stay on top.
// best: score out of 100 from match, nearness to the buyer, freshness, quality and popularity.
const sortOptions = {
  best: { icon: Sparkles },
  newest: { icon: Clock },
  'price-low': { icon: IndianRupee },
  'price-high': { icon: IndianRupee },
}

const filterOptions = [{ key: 'delivery', label: 'deliveryAvailable' }]

const views = [
  { id: 'grid', label: 'gridView', icon: Grid3x3 },
  { id: 'list', label: 'listView', icon: List },
]

// Algorithm 8: shown when no listing matches every word. Says what is shown instead (listings with
// some of the words, or others in the same category) and offers a requirement filled in from the search.
function NothingFound({ t, search, typed, account }) {
  const text = t.nothing
  const names = (search.relatedTo ?? []).map((key) => t.exploreCategories[key] ?? t.categories[key] ?? key).join(' / ')
  const title = search.fallback === 'any' ? text.anyTitle(typed) : text.noneTitle(typed)
  const detail = search.fallback === 'any' ? text.anyText : search.fallback === 'related' ? text.relatedText(names) : null
  // Buyers post requirements; a guest signs in first and then comes back to the same draft.
  const canPost = !account || account.role === 'buyer'
  const draft = new URLSearchParams()
  if (search.requirement?.category) draft.set('category', search.requirement.category)
  if (search.requirement?.variety) draft.set('variety', search.requirement.variety)
  const form = `/requirements/new?${draft}`

  return (
    <section aria-labelledby="nothing-found" className="mt-4 flex flex-wrap items-center gap-4 rounded-[28px] border-2 border-amber-200 bg-amber-50/60 p-5 sm:flex-nowrap">
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-amber-500 text-white">
        <SearchX className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 basis-48">
        <h3 id="nothing-found" className="font-semibold text-amber-800">
          {title}
        </h3>
        {detail && <p className="text-sm text-amber-800/85">{detail}</p>}
        {canPost && <p className="text-sm text-amber-800/85">{text.requirementText}</p>}
      </div>
      {canPost && (
        <Link
          to={form}
          onClick={account ? undefined : () => rememberReturnTo(form)}
          className="shrink-0 rounded-full bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-amber-500/20 transition hover:-translate-y-0.5 hover:bg-amber-600"
        >
          {text.postRequirement}
        </Link>
      )}
    </section>
  )
}

function ExplorePage() {
  const t = useT()
  const text = t.explore
  const account = useAccount()
  const [params, setParams] = useSearchParams()
  const [view, setView] = useState('grid')
  const [sortId, setSortId] = useState('best')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [filters, setFilters] = useState({})
  const searchRef = useRef(null)
  const counts = useCategoryCounts()

  const query = (params.get('q') ?? '').trim()
  const category = categories.find(({ id }) => id === params.get('category'))
  const SortIcon = sortOptions[sortId].icon
  const activeFilters = filterOptions.filter(({ key }) => filters[key]).length
  // Searched on the server: finds every listing (not just the first 100), local names and typos.
  const { cards, count, status, stale, search, hasMore, loadingMore, loadMore, reload } = useListingSearch({
    q: query,
    category: category?.id,
    delivery: Boolean(filters.delivery),
    sort: sortId,
  })
  const nothingListed = !query && !category && !filters.delivery && count === 0

  // Keep the box in step with the URL, but never overwrite what is being typed.
  useEffect(() => {
    if (document.activeElement !== searchRef.current) searchRef.current.value = query
  }, [query])

  function setParam(key, value) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true, preventScrollReset: true },
    )
  }

  // Algorithm 7: a suggestion fills the box; a category suggestion becomes the category filter.
  function pickSuggestion(suggestion) {
    searchRef.current.value = suggestion.query
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (suggestion.query) next.set('q', suggestion.query)
        else next.delete('q')
        if (suggestion.category) next.set('category', suggestion.category)
        return next
      },
      { replace: true, preventScrollReset: true },
    )
    searchRef.current.blur()
  }

  return (
    <main>
      <h1 className="sr-only">{text.title}</h1>

      <div className="border-b border-card-line">
        <div className="mx-auto max-w-screen-2xl px-4 py-4">
          <form
            role="search"
            onSubmit={(event) => {
              event.preventDefault()
              searchRef.current.blur()
            }}
            className="relative flex h-12 items-center gap-2.5 rounded-full border-2 border-card-line px-3.5 focus-within:border-primary"
          >
            <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
            <SuggestInput
              inputRef={searchRef}
              onPick={pickSuggestion}
              type="search"
              aria-label={text.searchLabel}
              placeholder={text.searchPlaceholder}
              defaultValue={query}
              onChange={(event) => setParam('q', event.target.value)}
              className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted"
            />
          </form>

          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              aria-expanded={filtersOpen}
              aria-controls="filters"
              onClick={() => setFiltersOpen((open) => !open)}
              className="flex h-9 items-center gap-2 rounded-2xl border-2 border-primary/20 px-4 text-xs font-semibold text-foreground transition hover:bg-primary-soft"
            >
              <SlidersHorizontal className="size-4" aria-hidden="true" />
              {text.filters}{activeFilters > 0 && ` (${activeFilters})`}
            </button>

            <div className="relative flex items-center">
              <ArrowUpDown className="pointer-events-none absolute left-3 size-4 text-muted" aria-hidden="true" />
              <SortIcon className="pointer-events-none absolute left-9 size-4" aria-hidden="true" />
              <select
                aria-label={text.sortBy}
                value={sortId}
                onChange={(event) => setSortId(event.target.value)}
                className="field-sizing-content h-10 min-w-40 cursor-pointer appearance-none rounded-xl border border-card-line bg-transparent pr-9 pl-[60px] text-sm text-foreground"
              >
                {Object.keys(sortOptions).map((id) => (
                  <option key={id} value={id}>
                    {text.sorts[id]}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 size-4 text-muted" aria-hidden="true" />
            </div>

            <div className="ml-auto hidden gap-1 rounded-2xl bg-[#f3f5f3] p-1 sm:flex">
              {views.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-label={text[label]}
                  aria-pressed={view === id}
                  onClick={() => setView(id)}
                  className={`grid size-8 place-items-center rounded-xl transition ${view === id ? 'bg-primary text-white' : 'text-foreground hover:bg-white'}`}
                >
                  <Icon className="size-4" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>

          {filtersOpen && (
            <div id="filters" className="mt-4 flex flex-wrap gap-x-6 gap-y-3 text-sm text-foreground">
              {filterOptions.map(({ key, label }) => (
                <label key={key} className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(filters[key])}
                    onChange={(event) => setFilters({ ...filters, [key]: event.target.checked })}
                    className="size-4 accent-primary"
                  />
                  {text[label]}
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-screen-2xl px-4 pt-6 pb-16">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">{text.categories}</h2>
        {/* Phones: two rows that scroll sideways. */}
        <div className="mt-6 -mx-4 grid snap-x scroll-px-4 auto-cols-[8.5rem] grid-flow-col grid-rows-2 gap-3 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-3 sm:grid-rows-none sm:overflow-visible sm:px-0 sm:py-0 lg:grid-cols-5">
          {categories.map(({ id, icon: Icon, color }, i) => {
            const selected = category?.id === id
            return (
              <button
                key={id}
                type="button"
                aria-pressed={selected}
                onClick={() => setParam('category', !selected && id)}
                style={{ animationDelay: `${i * 40}ms` }}
                className={`group flex snap-start animate-fade-up flex-col items-center rounded-[32px] border p-4 transition duration-300 hover:-translate-y-1 hover:shadow-lg hover:shadow-black/5 active:scale-95 ${selected ? 'border-primary bg-primary-soft' : 'border-transparent bg-white hover:border-card-line'}`}
              >
                <span className={`mb-3 grid size-12 place-items-center rounded-full transition duration-300 group-hover:scale-110 group-hover:rotate-6 ${color}`}>
                  <Icon className="size-6" aria-hidden="true" />
                </span>
                <span className="text-sm font-medium text-foreground">{t.exploreCategories[id]}</span>
                <span className="mt-0.5 text-xs text-muted">{text.categoryCount(counts[id].toLocaleString('en-IN'))}</span>
              </button>
            )
          })}
        </div>

        <h2 className="mt-6 text-xl font-bold tracking-tight text-foreground">{category ? t.exploreCategories[category.id] : text.allListings}</h2>
        <p role="status" className="text-sm text-muted">
          {status === 'ready' ? text.results(count) : status === 'error' ? text.loadError : text.loading}
        </p>
        {search?.correctedTo && <p className="mt-1 text-sm font-medium text-primary">{text.correctedTo(search.correctedTo)}</p>}
        {search?.noExactMatch && <NothingFound t={t} search={search} typed={search.correctedTo ?? query} account={account} />}

        {status === 'error' ? (
          <button
            type="button"
            onClick={reload}
            className="mt-4 rounded-2xl bg-primary px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-primary/90"
          >
            {text.retry}
          </button>
        ) : cards.length > 0 ? (
          <>
            {/* While a new search loads, the old cards stay (faded) so the page does not jump. */}
            <div
              aria-busy={stale}
              className={`mt-6 grid gap-6 transition-opacity ${stale ? 'opacity-50' : ''} ${view === 'grid' ? 'sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4' : 'xl:grid-cols-2'}`}
            >
              {cards.map((listing, i) => (
                <Reveal key={listing.id} delay={(i % 4) * 80} className="h-full">
                  <CropCard listing={listing} row={view === 'list'} />
                </Reveal>
              ))}
            </div>
            {hasMore && (
              <div className="mt-8 text-center">
                <button
                  type="button"
                  onClick={loadMore}
                  disabled={loadingMore}
                  className="rounded-2xl border-2 border-primary px-6 py-2.5 text-sm font-semibold text-primary transition hover:bg-primary-soft disabled:opacity-60"
                >
                  {loadingMore ? text.loading : text.showMore}
                </button>
              </div>
            )}
          </>
        ) : status !== 'ready' ? null : nothingListed ? (
          <p className="py-16 text-center text-muted">{text.empty}</p>
        ) : (
          <div className="py-16 text-center">
            {!search?.noExactMatch && <p className="text-muted">{text.noMatch}</p>}
            <button
              type="button"
              onClick={() => {
                setFilters({})
                setParams({}, { replace: true, preventScrollReset: true })
              }}
              className="mt-4 rounded-2xl bg-primary px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-primary/90"
            >
              {text.showAll}
            </button>
          </div>
        )}
      </div>
    </main>
  )
}

export default ExplorePage
