import { HelpCircle, LoaderCircle, MessageCircleQuestion, Search } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { FaqList } from '../../components/FaqList.jsx'
import { useAccount } from '../../lib/account.js'
import { faqCategories, useFaqs } from '../../lib/content.js'
import { useT } from '../../lib/i18n.js'
import { rememberReturnTo } from '../../lib/returnTo.js'

const box = 'rounded-[28px] bg-white shadow-sm ring-1 ring-card-line'

// /faq: questions and answers, searchable, by category. Guests can read it too.
function FaqPage() {
  const t = useT()
  const text = t.content.faq
  const account = useAccount()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const category = faqCategories.includes(params.get('category')) ? params.get('category') : ''
  const { items, status, searching, reload } = useFaqs(q, { category })
  const change = (key, value) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true, preventScrollReset: true },
    )
  const groups = faqCategories.map((id) => [id, items.filter((f) => f.category === id)]).filter(([, list]) => list.length)

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8faf8]">
      <div className="mx-auto max-w-3xl px-4 py-8 md:py-12">
        <div className="flex items-center gap-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
            <HelpCircle className="size-7" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">{text.title}</h1>
            <p className="mt-1 text-muted">{text.intro}</p>
          </div>
        </div>

        <label htmlFor="faq-search" className="sr-only">
          {text.search}
        </label>
        <div className="relative mt-6">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            id="faq-search"
            type="search"
            value={q}
            onChange={(e) => change('q', e.target.value)}
            maxLength={200}
            placeholder={text.searchPlaceholder}
            className="h-14 w-full rounded-full border-2 border-card-line bg-white pr-5 pl-12 text-foreground outline-none transition placeholder:text-muted focus:border-primary"
          />
        </div>

        <div role="group" aria-label={text.title} className="mt-4 flex flex-wrap gap-2">
          {['', ...faqCategories].map((id) => (
            <button
              key={id || 'all'}
              type="button"
              aria-pressed={category === id}
              onClick={() => change('category', id)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ring-1 transition ${category === id ? 'bg-primary text-white ring-primary' : 'bg-white text-muted ring-card-line hover:text-foreground'}`}
            >
              {id ? t.content.faqCategories[id] : text.all}
            </button>
          ))}
        </div>

        <div className="mt-6" aria-live="polite">
          {items.length === 0 && status !== 'ready' ? (
            <div role="status" className={`${box} px-6 py-12 text-center text-muted`}>
              {status === 'error' ? (
                <>
                  <p>{t.content.loadError}</p>
                  <button type="button" onClick={reload} className="mt-4 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white">
                    {t.content.retry}
                  </button>
                </>
              ) : (
                <p className="flex items-center justify-center gap-2">
                  <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                  {t.content.loading}
                </p>
              )}
            </div>
          ) : items.length === 0 ? (
            <p className={`${box} px-6 py-12 text-center text-muted`}>{searching ? text.noMatch : text.empty}</p>
          ) : searching ? (
            <FaqList key={items.map((f) => f.id).join()} t={t} items={items} openFirst />
          ) : (
            <div className="space-y-6">
              {groups.map(([id, list]) => (
                <section key={id} aria-labelledby={`faq-group-${id}`}>
                  <h2 id={`faq-group-${id}`} className="mb-3 text-lg font-semibold text-foreground">
                    {t.content.faqCategories[id]}
                  </h2>
                  <FaqList t={t} items={list} />
                </section>
              ))}
            </div>
          )}
        </div>

        <div className={`${box} mt-8 flex flex-col items-center gap-3 px-6 py-8 text-center`}>
          <MessageCircleQuestion className="size-10 text-primary" strokeWidth={1.5} aria-hidden="true" />
          <h2 className="text-xl font-semibold text-foreground">{text.stillNeed}</h2>
          <p className="max-w-sm text-sm text-muted">{text.stillNeedText}</p>
          <Link
            to={account ? '/help/new' : '/login'}
            onClick={() => account || rememberReturnTo('/help/new')}
            className="mt-1 inline-flex h-12 items-center rounded-full bg-primary px-6 font-semibold text-white shadow-lg shadow-primary/20 transition hover:bg-primary/90"
          >
            {account ? text.ask : text.login}
          </Link>
        </div>
      </div>
    </main>
  )
}

export default FaqPage
