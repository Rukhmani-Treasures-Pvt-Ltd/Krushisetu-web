import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { listingTitle } from '../../data/sellOptions.js'
import { useMyListings } from '../../lib/cropListings.js'
import { useT } from '../../lib/i18n.js'

function PublishedPage({ account }) {
  const t = useT()
  const { id } = useParams()
  const [params] = useSearchParams()
  const { listings, status } = useMyListings(account)
  const listing = listings.find((item) => item.id === id)

  if (!listing) return status === 'ready' || status === 'error' ? <Navigate to="/my-listings" replace /> : null
  const updated = params.has('updated')

  return (
    <main className="grid min-h-[calc(100svh-4rem)] place-items-center px-4 py-16">
      <div className="w-full max-w-md text-center">
        <span className="mx-auto grid size-24 animate-pop place-items-center rounded-full bg-primary-soft text-primary">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="size-11" aria-hidden="true">
            <path d="M5 12.5l4.5 4.5L19 7.5" pathLength="1" className="animate-[draw_0.6s_0.3s_ease-out_forwards] [stroke-dasharray:1] [stroke-dashoffset:1]" />
          </svg>
        </span>
        <h1 className="mt-8 animate-fade-up text-3xl font-bold tracking-tight text-foreground [animation-delay:200ms] [animation-fill-mode:both]">
          {updated ? t.published.updated : t.published.published}
        </h1>
        <p className="mt-3 animate-fade-up text-muted [animation-delay:300ms] [animation-fill-mode:both]">
          {t.published.live(listingTitle(listing, t.categories[listing.category]))}
        </p>
        <div className="mt-8 animate-fade-up space-y-4 [animation-delay:400ms] [animation-fill-mode:both]">
          <Link
            to="/my-listings"
            className="shine flex h-14 items-center justify-center rounded-full bg-primary text-lg font-medium text-white shadow-lg shadow-primary/20 transition hover:bg-primary/90"
          >
            {t.published.viewMyListings}
          </Link>
          <Link
            to="/sell"
            className="flex h-14 items-center justify-center rounded-full border-2 border-primary/20 text-lg font-medium text-foreground transition hover:border-primary/50 hover:bg-primary-soft/40"
          >
            {t.published.createAnother}
          </Link>
        </div>
      </div>
    </main>
  )
}

export default PublishedPage
