import { useEffect, useRef, useState } from 'react'
import { Clock, Eye, Images, MapPin, Package, Plus, Zap } from 'lucide-react'
import { Link } from 'react-router'
import { listingTitle } from '../data/sellOptions.js'
import { hoursLeft, isBoosted } from '../lib/boost.js'
import { deleteListing } from '../lib/cropListings.js'
import { useT } from '../lib/i18n.js'
import { timeAgo } from '../lib/time.js'

// A farmer's own listing, with Boost / Edit / Delete.
function MyListingCard({ listing }) {
  const t = useT()
  const [confirming, setConfirming] = useState(false)
  const cancelRef = useRef(null)
  const title = listingTitle(listing, t.categories[listing.category])
  const unit = t.units[listing.unit] ?? listing.unit

  useEffect(() => {
    if (confirming) cancelRef.current?.focus()
  }, [confirming])

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-[32px] border border-card-line bg-white shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-black/5">
      <div className="relative aspect-4/3 overflow-hidden bg-primary-soft">
        <img src={listing.photos[0]} alt={title} className="size-full object-cover transition duration-700 ease-out group-hover:scale-105" />
        <span className="absolute top-3 left-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-muted">
          {t.listing.grade(t.grades[listing.grade] ?? listing.grade)}
        </span>
        {isBoosted(listing) && (
          <span className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm">
            <Zap className="size-3 fill-current" aria-hidden="true" />
            {t.boost.boosted} · {t.boost.timeLeft(hoursLeft(listing))}
          </span>
        )}
        {listing.photos.length > 1 && (
          <span className="absolute right-3 bottom-3 flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-xs font-medium text-white">
            <Images className="size-3.5" aria-hidden="true" />
            {listing.photos.length}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <p className="text-xs text-muted">{t.categories[listing.category]}</p>
        <h3 className="truncate text-lg font-semibold tracking-tight text-foreground">{title}</h3>
        <div className="mt-2 flex items-baseline justify-between gap-2">
          <p className="text-sm text-muted">
            <span className="text-2xl font-bold text-primary-dark">₹{listing.price.toLocaleString('en-IN')}</span>/{unit}
          </p>
          <p className="text-sm text-foreground">
            {listing.quantity.toLocaleString('en-IN')} {unit}
          </p>
        </div>
        {listing.negotiable && <span className="mt-2 self-start rounded-full bg-primary px-3 py-1 text-xs font-semibold text-white">{t.common.negotiable}</span>}

        <div className="mt-3 space-y-1.5 border-t border-card-line pt-3 text-xs text-muted">
          <div className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-1">
              <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{listing.location}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <Clock className="size-3.5" aria-hidden="true" />
              {timeAgo(listing.createdAt, t.locale)}
            </span>
          </div>
          <p className="flex items-center gap-1">
            <Eye className="size-3.5" aria-hidden="true" />
            {t.listing.views(listing.views)}
          </p>
        </div>

        <div className="mt-auto pt-3">
          <div className="flex min-h-11 items-center justify-between gap-2 border-t border-card-line pt-3">
            {confirming ? (
              <>
                <span className="text-sm font-medium text-foreground">{t.listing.confirmDelete}</span>
                <span className="flex shrink-0 gap-2">
                  <button
                    ref={cancelRef}
                    type="button"
                    onClick={() => setConfirming(false)}
                    className="rounded-full px-3 py-1.5 text-sm font-medium text-foreground transition hover:bg-[#f3f5f3]"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteListing(listing.id)}
                    className="rounded-full bg-red-600 px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-red-700"
                  >
                    {t.listing.delete}
                  </button>
                </span>
              </>
            ) : (
              <>
                <Link
                  to={`/boost?listing=${listing.id}`}
                  className="rounded-full bg-amber-600 px-4 py-1.5 text-sm font-semibold whitespace-nowrap text-white shadow-sm transition hover:bg-amber-700"
                >
                  {t.listing.boostNow}
                </Link>
                <Link to={`/sell?edit=${listing.id}`} className="rounded-full px-3 py-1.5 text-sm font-medium text-foreground transition hover:bg-[#f3f5f3]">
                  {t.listing.edit}
                </Link>
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  className="rounded-full px-3 py-1.5 text-sm font-medium text-red-600 transition hover:bg-red-50"
                >
                  {t.listing.delete}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}

export function EmptyListings() {
  const t = useT()
  return (
    <div className="animate-fade-up rounded-[32px] border border-card-line bg-white px-6 py-12 text-center shadow-sm">
      <Package className="mx-auto size-14 text-slate-500" strokeWidth={1.5} aria-hidden="true" />
      <p className="mt-4 text-lg font-medium text-foreground">{t.listing.noListings}</p>
      <p className="mt-1 text-muted">{t.listing.startPosting}</p>
      <Link
        to="/sell"
        className="shine mt-5 inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 font-medium text-white shadow-lg shadow-primary/20 transition hover:bg-primary/90"
      >
        <Plus className="size-5" aria-hidden="true" />
        {t.listing.addYourCrop}
      </Link>
    </div>
  )
}

export default MyListingCard
