import { useEffect, useRef, useState } from 'react'
import { BarChart3, CircleAlert, Clock, Eye, Images, MapPin, Package, Phone, Plus, Users, Zap } from 'lucide-react'
import { Link } from 'react-router'
import { listingTitle } from '../data/sellOptions.js'
import { boostClock, boostDay, endsSoon, hoursLeft, isBoosted, recentlyEnded } from '../lib/boost.js'
import { deleteListing } from '../lib/cropListings.js'
import { useT } from '../lib/i18n.js'
import { timeAgo } from '../lib/time.js'
import BoostReportDialog from './BoostReportDialog.jsx'
import ListingBuyersDialog from './ListingBuyersDialog.jsx'

// A farmer's own listing, with Boost / Edit / Delete.
function MyListingCard({ listing }) {
  const t = useT()
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteFailed, setDeleteFailed] = useState(false)
  const [showBuyers, setShowBuyers] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const cancelRef = useRef(null)
  const live = listing.status === 'active'
  const title = listingTitle(listing, t.categories[listing.category])
  const unit = t.units[listing.unit] ?? listing.unit
  const priceUnit = t.units[listing.priceUnit] ?? listing.priceUnit ?? unit
  const boosted = live && isBoosted(listing)
  const ended = live && !boosted ? recentlyEnded(listing) : null
  // Algorithm 4 numbers of the running or last boost (owner only), and a tip when few buyers open it.
  const report = boosted && listing.boost.shown !== undefined ? listing.boost : ended
  const lowClicks = report?.tips?.find((tip) => tip.code === 'low_clicks')
  const reportButton = (
    <button type="button" onClick={() => setShowReport(true)} className="flex shrink-0 items-center gap-1 font-semibold text-amber-700 underline underline-offset-2">
      <BarChart3 className="size-3.5" aria-hidden="true" />
      {t.boost.fullReport}
    </button>
  )

  useEffect(() => {
    if (confirming) cancelRef.current?.focus()
  }, [confirming])

  async function remove() {
    setDeleting(true)
    setDeleteFailed(false)
    try {
      await deleteListing(listing.id)
    } catch {
      setDeleteFailed(true)
      setDeleting(false)
    }
  }

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-[32px] border border-card-line bg-white shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-black/5">
      <div className="relative aspect-4/3 overflow-hidden bg-primary-soft">
        <img src={listing.photos[0]} alt={title} className="size-full object-cover transition duration-700 ease-out group-hover:scale-105" />
        <span className="absolute top-3 left-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-muted">
          {t.listing.grade(t.grades[listing.grade] ?? listing.grade)}
        </span>
        {!live && (
          <span className="absolute top-3 right-3 rounded-full bg-slate-800/85 px-2.5 py-1 text-[11px] font-semibold text-white">
            {t.listing.status[listing.status] ?? listing.status}
          </span>
        )}
        {boosted && (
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
            <span className="text-2xl font-bold text-primary-dark">₹{listing.price.toLocaleString('en-IN')}</span>/{priceUnit}
          </p>
          <p className="text-sm text-foreground">
            {listing.quantity.toLocaleString('en-IN')} {unit}
          </p>
        </div>
        {listing.negotiable && <span className="mt-2 self-start rounded-full bg-primary px-3 py-1 text-xs font-semibold text-white">{t.common.negotiable}</span>}
        {listing.status === 'rejected' && listing.rejectReason && (
          <p className="mt-3 flex gap-1.5 rounded-2xl bg-red-50 p-3 text-xs text-red-700">
            <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
            {t.listing.rejectedBecause(listing.rejectReason)}
          </p>
        )}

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
          <p className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1">
              <Eye className="size-3.5" aria-hidden="true" />
              {t.listing.views(listing.views)}
            </span>
            {listing.contacts > 0 && (
              <span className="flex items-center gap-1 font-medium text-primary">
                <Phone className="size-3.5" aria-hidden="true" />
                {t.listing.contacts(listing.contacts)}
              </span>
            )}
          </p>
          {boosted && report && (
            <div className="text-amber-800">
              <p className="flex items-start gap-1">
                <Zap className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                {t.boost.during(report)}
              </p>
              <p className="flex items-center justify-between gap-2 pl-[18px]">
                <span>{t.boost.places(report)}</span>
                {reportButton}
              </p>
            </div>
          )}
          {lowClicks && (
            <p className="flex gap-1.5 rounded-2xl bg-amber-50 px-3 py-2 text-amber-900">
              <CircleAlert className="size-3.5 shrink-0 text-amber-600" aria-hidden="true" />
              {t.boost.lowClicks(lowClicks.clickRate)}
            </p>
          )}
          {boosted && endsSoon(listing) && (
            <p className="flex items-center justify-between gap-2 rounded-2xl bg-amber-50 px-3 py-2 text-amber-900">
              <span className="flex items-center gap-1">
                <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                {t.boost.endsSoon(boostClock(listing.boost.until, t.locale))}
              </span>
              <Link to={`/boost?for=${listing.id}`} className="font-semibold text-amber-700 underline underline-offset-2">
                {t.boost.extend}
              </Link>
            </p>
          )}
          {ended && (
            <div className="rounded-2xl bg-amber-50 px-3 py-2 text-amber-900">
              <p className="font-semibold">{t.boost.ended(boostDay(ended.endedAt, t.locale))}</p>
              <p>{t.boost.report(ended)}</p>
              <p>{t.boost.places(ended)}</p>
              <p className="mt-1 flex items-center justify-between gap-2">
                {reportButton}
                <Link to={`/boost?for=${listing.id}`} className="shrink-0 font-semibold text-amber-700 underline underline-offset-2">
                  {t.boost.boostAgain}
                </Link>
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setShowBuyers(true)}
            className="flex w-full items-center justify-center gap-1.5 rounded-full bg-primary-soft py-2 text-xs font-semibold text-primary transition hover:bg-primary-soft/70"
          >
            <Users className="size-3.5" aria-hidden="true" />
            {t.listing.seeBuyers(listing.contacts ?? 0)}
          </button>
        </div>
        {showBuyers && <ListingBuyersDialog listing={listing} title={title} onClose={() => setShowBuyers(false)} />}
        {showReport && <BoostReportDialog listing={listing} title={title} onClose={() => setShowReport(false)} />}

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
                    onClick={remove}
                    disabled={deleting}
                    className="rounded-full bg-red-600 px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-60"
                  >
                    {t.listing.delete}
                  </button>
                </span>
              </>
            ) : (
              <>
                {live ? (
                  <Link
                    to={`/boost?for=${listing.id}`}
                    className="rounded-full bg-amber-600 px-4 py-1.5 text-sm font-semibold whitespace-nowrap text-white shadow-sm transition hover:bg-amber-700"
                  >
                    {t.listing.boostNow}
                  </Link>
                ) : (
                  <span />
                )}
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
          {deleteFailed && (
            <p role="alert" className="mt-2 text-xs text-red-600">
              {t.listing.deleteError}
            </p>
          )}
        </div>
      </div>
    </article>
  )
}

// Shown instead of the list while it loads, or if it could not be loaded.
export function ListingsStatus({ status, onRetry }) {
  const t = useT()
  return (
    <div role="status" className="rounded-[32px] border border-card-line bg-white px-6 py-12 text-center text-muted shadow-sm">
      <p>{status === 'error' ? t.listing.loadError : t.listing.loading}</p>
      {status === 'error' && (
        <button type="button" onClick={onRetry} className="mt-4 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white transition hover:bg-primary/90">
          {t.listing.retry}
        </button>
      )}
    </div>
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
