import { useEffect, useRef, useState } from 'react'
import { BadgeCheck, Calendar, Eye, LoaderCircle, Lock, MapPin, MessageCircle, Package, Phone, Sprout, Star, Truck, Wheat, X } from 'lucide-react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { listingTitle } from '../data/sellOptions.js'
import { useAccount } from '../lib/account.js'
import { contactCredits, findContact, unlockContact, useContacts } from '../lib/buyer.js'
import { countView, useListingsById } from '../lib/cropListings.js'
import { useT } from '../lib/i18n.js'
import { formatPhone } from '../lib/phone.js'
import { timeAgo } from '../lib/time.js'

// Shows the pop-up for ?listing= on any page. Mounted once in the layout.
export function ListingDialogHost() {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const id = params.get('listing')
  const find = useListingsById(id ? [id] : [])
  const listing = id && find(id)
  if (!listing) return null

  function close() {
    if (location.state?.listingDialog) return navigate(-1)
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete('listing')
        return next
      },
      { replace: true, preventScrollReset: true },
    )
  }

  return <ListingDialog key={id} listing={listing} onClose={close} />
}

const button = 'flex h-12 items-center justify-center gap-2 rounded-full px-5 font-semibold transition hover:-translate-y-0.5'

function ContactBox({ t, listing, title }) {
  const account = useAccount()
  const { contacts } = useContacts(account)
  const { pathname, search } = useLocation()
  const [busy, setBusy] = useState(false)
  const [askToBuy, setAskToBuy] = useState(false)
  const [failed, setFailed] = useState(false)
  const source = listing.source
  const text = t.buyer.dialog
  const note = (message, action) => (
    <div className="rounded-2xl bg-[#f3f5f3] p-4 text-sm text-muted">
      <p>{message}</p>
      {action}
    </div>
  )

  if (!account)
    return note(
      text.loginToContact,
      <Link to="/login" className={`${button} shine mt-3 w-full bg-primary text-white`}>
        {text.login}
      </Link>,
    )
  if (source.ownerId === account.id)
    return note(
      text.ownListing,
      <Link to={`/sell?edit=${source.id}`} className="mt-2 inline-block font-semibold text-primary hover:underline">
        {text.editListing}
      </Link>,
    )
  if (account.role !== 'buyer') return note(text.farmerAccount)

  const contact = findContact(contacts, listing)
  if (contact) {
    const digits = contact.phone.replace(/\D/g, '')
    return (
      <div className="animate-fade-up rounded-2xl border border-primary/20 bg-primary-soft/50 p-4">
        <p className="text-xs font-medium text-muted">{text.number}</p>
        <p className="mt-0.5 text-2xl font-bold tracking-wide text-foreground">+91 {formatPhone(contact.phone)}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <a href={`tel:${contact.phone}`} className={`${button} shine bg-primary text-white shadow-md shadow-primary/20`}>
            <Phone className="size-4" aria-hidden="true" />
            {text.call}
          </a>
          <a
            href={`https://wa.me/${digits}?text=${encodeURIComponent(text.whatsappText(title))}`}
            target="_blank"
            rel="noreferrer"
            className={`${button} bg-whatsapp text-white shadow-md`}
          >
            <MessageCircle className="size-4" aria-hidden="true" />
            {text.whatsapp}
          </a>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-primary">
          <BadgeCheck className="size-3.5" aria-hidden="true" />
          {text.saved}
        </p>
      </div>
    )
  }

  const credits = contactCredits(account)
  async function getNumber() {
    if (credits < 1) return setAskToBuy(true)
    setBusy(true)
    setFailed(false)
    try {
      await unlockContact(listing)
    } catch (error) {
      if (error.code === 'no_credits') setAskToBuy(true)
      else setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={getNumber}
        disabled={busy}
        className={`${button} shine w-full bg-primary text-white shadow-lg shadow-primary/20 disabled:opacity-60`}
      >
        {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Lock className="size-4" aria-hidden="true" />}
        {text.getNumber}
      </button>
      {credits > 0 && <p className="mt-2 text-center text-xs text-muted">{text.usesOne(credits)}</p>}
      {failed && (
        <p role="alert" className="mt-2 text-center text-sm text-red-600">
          {text.unlockError}
        </p>
      )}
      {askToBuy && (
        <div role="status" className="mt-3 animate-fade-up rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p>{text.noCredits}</p>
          <Link
            to={`/plans?back=${encodeURIComponent(pathname + search)}`}
            className={`${button} shine mt-3 w-full bg-amber-500 text-white shadow-md shadow-amber-500/20 hover:bg-amber-600`}
          >
            {text.seePlans}
          </Link>
        </div>
      )}
    </div>
  )
}

function Gallery({ t, photos, title }) {
  const [index, setIndex] = useState(0)
  return (
    <div>
      <div className="relative aspect-4/3 overflow-hidden rounded-3xl bg-primary-soft">
        {photos.length > 0 ? (
          <img key={index} src={photos[index]} alt={title} className="size-full animate-[fade-up_0.3s_ease-out] object-cover" />
        ) : (
          <Sprout className="absolute inset-0 m-auto size-16 text-primary/40" aria-hidden="true" />
        )}
      </div>
      {photos.length > 1 && (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {photos.map((photo, i) => (
            <button
              key={i}
              type="button"
              aria-label={t.buyer.dialog.photo(i + 1)}
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
              className={`size-16 shrink-0 overflow-hidden rounded-xl ring-2 transition ${i === index ? 'ring-primary' : 'ring-transparent opacity-70 hover:opacity-100'}`}
            >
              <img src={photo} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function ListingDialog({ listing, onClose }) {
  const t = useT()
  const ref = useRef(null)
  const text = t.buyer.dialog
  const { source, seller } = listing
  const title = listingTitle(source, t.categories[source.category])
  const group = t.exploreCategories[listing.category] ?? listing.variety
  const unit = t.units[listing.unitId]
  const deliveryLabel = t.delivery[source.delivery]?.label

  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    const root = document.documentElement
    root.style.overflow = 'hidden'
    return () => {
      root.style.overflow = ''
      if (dialog.open) dialog.close()
    }
  }, [])

  // Count one view when the pop-up opens (the server ignores the owner and repeat visits).
  useEffect(() => countView(source), [source])

  const facts = [
    { icon: Package, label: text.available, value: `${listing.quantity.toLocaleString('en-IN')} ${unit}` },
    { icon: Wheat, label: text.grade, value: t.grades[listing.grade] ?? listing.grade },
    { icon: Truck, label: text.delivery, value: deliveryLabel },
    { icon: MapPin, label: text.location, value: listing.location },
    { icon: Calendar, label: text.posted, value: timeAgo(source.createdAt, t.locale) },
    { icon: Eye, label: text.views, value: source.views.toLocaleString('en-IN') },
  ]

  return (
    <dialog
      ref={ref}
      aria-labelledby="listing-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => event.target === ref.current && onClose()}
      className="m-auto max-h-[92svh] w-[calc(100%-1.5rem)] max-w-4xl animate-[fade-up_0.25s_ease-out] overflow-y-auto rounded-[32px] bg-white p-0 text-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    >
      <div className="relative grid gap-6 p-5 md:grid-cols-2 md:p-7">
        <button
          type="button"
          onClick={onClose}
          aria-label={text.close}
          className="absolute top-3 right-3 z-10 grid size-10 place-items-center rounded-full bg-white/90 text-foreground shadow-md transition hover:bg-[#f3f5f3] md:top-4 md:right-4"
        >
          <X className="size-5" aria-hidden="true" />
        </button>

        <Gallery t={t} photos={source.photos} title={title} />

        <div className="min-w-0">
          <p className="text-sm text-muted">{group}</p>
          <h2 id="listing-title" className="pr-10 text-2xl font-bold tracking-tight md:text-3xl">
            {title}
          </h2>
          <div className="mt-2 flex flex-wrap gap-2 text-xs font-semibold">
            {listing.boosted && (
              <span className="flex items-center gap-1 rounded-full bg-sponsored px-2.5 py-1 text-white">
                <Star className="size-3 fill-current" aria-hidden="true" />
                {t.card.sponsored}
              </span>
            )}
            {seller.verified && (
              <span className="flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 text-primary">
                <BadgeCheck className="size-3.5" aria-hidden="true" />
                {t.card.verified}
              </span>
            )}
            {source.negotiable && <span className="rounded-full bg-primary px-2.5 py-1 text-white">{t.common.negotiable}</span>}
          </div>

          <p className="mt-4">
            <span className="text-3xl font-bold text-primary">₹{listing.price.toLocaleString('en-IN')}</span>
            <span className="ml-1 text-muted">{text.perUnit(unit)}</span>
          </p>

          <dl className="mt-4 grid grid-cols-2 gap-3">
            {facts.map(({ icon: Icon, label, value }) => (
              <div key={label} className="rounded-2xl bg-[#f6f8f6] px-3 py-2.5">
                <dt className="flex items-center gap-1.5 text-xs text-muted">
                  <Icon className="size-3.5" aria-hidden="true" />
                  {label}
                </dt>
                <dd className="mt-0.5 truncate text-sm font-medium">{value}</dd>
              </div>
            ))}
          </dl>

          {source.description && (
            <section className="mt-4">
              <h3 className="text-sm font-semibold">{text.about}</h3>
              <p className="mt-1 text-sm whitespace-pre-line text-muted">{source.description}</p>
            </section>
          )}

          <section className="mt-5 border-t border-card-line pt-4">
            <h3 className="sr-only">{text.seller}</h3>
            <div className="flex items-center gap-3">
              {seller.photo ? (
                <img src={seller.photo} alt="" className="size-11 shrink-0 rounded-full object-cover" />
              ) : (
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-soft font-bold text-primary" aria-hidden="true">
                  {seller.name[0]}
                </span>
              )}
              <div className="min-w-0">
                <p className="flex items-center gap-1 font-semibold">
                  {seller.name}
                  {seller.verified && <BadgeCheck className="size-4 text-primary" role="img" aria-label={t.card.verifiedSeller} />}
                </p>
                <p className="flex items-center text-xs text-muted">
                  {seller.rating != null ? (
                    <>
                      <Star className="mr-0.5 size-3 fill-amber-400 text-amber-400" role="img" aria-label={t.card.rating} />
                      {seller.rating}
                      <span className="mx-2" aria-hidden="true">•</span>
                      {t.card.deals(seller.deals)}
                    </>
                  ) : (
                    t.card.newSeller
                  )}
                </p>
              </div>
            </div>
          </section>

          <div className="mt-4">
            <ContactBox t={t} listing={listing} title={title} />
          </div>
        </div>
      </div>
    </dialog>
  )
}
