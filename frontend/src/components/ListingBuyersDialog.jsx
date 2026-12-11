import { useEffect, useState } from 'react'
import { LoaderCircle, MapPin, ShieldCheck, Users, X } from 'lucide-react'
import { loadListingBuyers } from '../lib/cropListings.js'
import { useT } from '../lib/i18n.js'
import { useModal } from '../lib/modal.js'

// The buyers who got the farmer's number from one listing: name, area and date.
// Their phone numbers are never shown (the server does not send them).
function ListingBuyersDialog({ listing, title, onClose }) {
  const t = useT()
  const text = t.listing
  const modal = useModal(onClose)
  // No buyers yet: nothing to ask the server.
  const none = listing.contacts === 0
  const [result, setResult] = useState({ status: none ? 'ready' : 'loading', buyers: [] })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (none) return
    let current = true
    loadListingBuyers(listing.id)
      .then((buyers) => current && setResult({ status: 'ready', buyers }))
      .catch(() => current && setResult({ status: 'error', buyers: [] }))
    return () => {
      current = false
    }
  }, [listing.id, attempt, none])

  function retry() {
    setResult({ status: 'loading', buyers: [] })
    setAttempt((n) => n + 1)
  }

  const place = (buyer) => [buyer.district, buyer.state && (t.states?.[buyer.state] ?? buyer.state)].filter(Boolean).join(', ')
  const day = (value) => new Date(value).toLocaleDateString(t.locale, { day: 'numeric', month: 'short', year: 'numeric' })

  return (
    <dialog
      {...modal}
      aria-labelledby="listing-buyers-title"
      className="m-auto w-[calc(100%-1.5rem)] max-w-md animate-[fade-up_0.25s_ease-out] rounded-[32px] bg-white p-0 text-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    >
      <div className="relative p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label={text.close}
          className="absolute top-3 right-3 grid size-10 place-items-center rounded-full text-muted transition hover:bg-[#f3f5f3] hover:text-foreground"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
        <span className="grid size-12 place-items-center rounded-full bg-primary-soft text-primary">
          <Users className="size-6" aria-hidden="true" />
        </span>
        <h2 id="listing-buyers-title" className="mt-4 pr-8 text-xl font-bold tracking-tight">
          {text.buyersTitle}
        </h2>
        <p className="mt-0.5 text-sm font-medium text-foreground">{title}</p>
        <p className="mt-2 flex gap-1.5 text-xs text-muted">
          <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
          {text.buyersText}
        </p>

        <div className="mt-5 max-h-[50svh] overflow-y-auto">
          {result.status === 'loading' ? (
            <p role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-muted">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              {text.buyersLoading}
            </p>
          ) : result.status === 'error' ? (
            <div role="alert" className="py-6 text-center text-sm text-muted">
              <p>{text.buyersError}</p>
              <button type="button" onClick={retry} className="mt-3 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white">
                {text.retry}
              </button>
            </div>
          ) : result.buyers.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">{text.noBuyers}</p>
          ) : (
            <ul className="divide-y divide-card-line">
              {result.buyers.map((buyer) => (
                <li key={buyer.id} className="flex items-center gap-3 py-3">
                  {buyer.photo ? (
                    <img src={buyer.photo} alt="" className="size-11 shrink-0 rounded-full object-cover" />
                  ) : (
                    <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-soft font-bold text-primary" aria-hidden="true">
                      {buyer.name[0]}
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-foreground">{buyer.name}</span>
                    {place(buyer) && (
                      <span className="flex items-center gap-1 text-xs text-muted">
                        <MapPin className="size-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{place(buyer)}</span>
                      </span>
                    )}
                    <span className="block text-xs text-muted">{text.contactedOn(day(buyer.contactedAt))}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </dialog>
  )
}

export default ListingBuyersDialog
