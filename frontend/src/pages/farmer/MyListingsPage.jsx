import { ArrowLeft, Plus } from 'lucide-react'
import { Link } from 'react-router'
import MyListingCard, { EmptyListings, ListingsStatus } from '../../components/MyListingCard.jsx'
import { useMyListings } from '../../lib/cropListings.js'
import { useT } from '../../lib/i18n.js'

function MyListingsPage({ account }) {
  const t = useT()
  const { listings: mine, status, reload } = useMyListings(account)

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8faf8]">
      <div className="mx-auto max-w-6xl px-4 py-8 md:py-10">
        <Link to="/" className="group inline-flex items-center gap-2 text-sm text-muted transition hover:text-foreground">
          <ArrowLeft className="size-4 transition group-hover:-translate-x-1" aria-hidden="true" />
          {t.common.dashboard}
        </Link>
        <div className="mt-4 mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">{t.common.myListings}</h1>
            <p className="mt-1 text-muted">{t.listing.count(mine.length)}</p>
          </div>
          {mine.length > 0 && (
            <Link
              to="/sell"
              className="shine flex h-11 items-center gap-2 rounded-full bg-primary px-5 font-medium text-white shadow-lg shadow-primary/20 transition hover:bg-primary/90"
            >
              <Plus className="size-4" aria-hidden="true" />
              {t.common.sellYourCrop}
            </Link>
          )}
        </div>

        {mine.length === 0 && status !== 'ready' ? (
          <ListingsStatus status={status} onRetry={reload} />
        ) : mine.length > 0 ? (
          <div className="stagger grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {mine.map((listing) => (
              <MyListingCard key={listing.id} listing={listing} />
            ))}
          </div>
        ) : (
          <EmptyListings />
        )}
      </div>
    </main>
  )
}

export default MyListingsPage
