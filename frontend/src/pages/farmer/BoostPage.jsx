import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronDown, CircleAlert, CircleCheck, Plus, Star, Zap } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { listingTitle } from '../../data/sellOptions.js'
import { boostEnds } from '../../lib/boost.js'
import { ListingsStatus } from '../../components/MyListingCard.jsx'
import { fetchBoostPreview, useMyListings } from '../../lib/cropListings.js'
import { useT } from '../../lib/i18n.js'
import { pay, paymentMessage, usePaymentConfig } from '../../lib/payments.js'

const card = 'rounded-2xl border border-card-line bg-white p-5 shadow-sm'

const formatTime = (time, locale) => new Date(time).toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

function Benefits({ t }) {
  return (
    <section className={card}>
      <h2 className="font-semibold text-foreground">{t.boost.benefitsTitle}</h2>
      <ul className="mt-3 space-y-2.5">
        {t.boost.benefits.map((benefit) => (
          <li key={benefit} className="flex items-center gap-3 text-sm text-foreground">
            <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
            {benefit}
          </li>
        ))}
      </ul>
    </section>
  )
}

// A native select (accessible, works with the keyboard) under a styled label showing the choice.
function ListingPicker({ t, mine, selected, onSelect }) {
  const label = (listing) => {
    const unit = t.units[listing.priceUnit] ?? listing.priceUnit ?? t.units[listing.unit]
    return { title: listingTitle(listing, t.categories[listing.category]), price: `₹${listing.price.toLocaleString('en-IN')}/${unit}` }
  }
  const current = label(selected)
  const ends = boostEnds(selected)

  return (
    <section className={card}>
      <h2 className="font-semibold text-foreground">
        <label htmlFor="boost-listing">{t.boost.selectTitle}</label>
      </h2>
      <div className="relative mt-4 flex h-12 items-center rounded-xl border border-card-line bg-white px-4 transition focus-within:border-amber-500 focus-within:ring-2 focus-within:ring-amber-500/20 hover:border-amber-400">
        <span className="min-w-0 flex-1 truncate text-sm text-foreground" aria-hidden="true">
          <span className="font-semibold">{current.title}</span> - {current.price}
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden="true" />
        <select
          id="boost-listing"
          value={selected.id}
          onChange={(event) => onSelect(event.target.value)}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        >
          {mine.map((listing) => {
            const { title, price } = label(listing)
            return (
              <option key={listing.id} value={listing.id}>
                {title} - {price}
                {boostEnds(listing) ? ` (${t.boost.boosted})` : ''}
              </option>
            )
          })}
        </select>
      </div>
      {ends > 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <Zap className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
          {t.boost.extends(formatTime(ends, t.locale))}
        </p>
      )}
    </section>
  )
}

// Smart Boost preview: where the chosen listing shows for buyers in its district who search its crop,
// without and with a boost, and what would make the boost stronger (price, photos/description).
function BoostPreview({ t, listing }) {
  const text = t.boost.preview
  // Asked again when another listing is chosen, after boosting, or after a price change.
  const key = `${listing.id}|${listing.boost?.until ?? ''}|${listing.price}`
  const [result, setResult] = useState({ key: null, data: null })

  useEffect(() => {
    let current = true
    fetchBoostPreview(listing.id)
      .then((data) => current && setResult({ key, data }))
      .catch(() => current && setResult({ key, data: null }))
    return () => {
      current = false
    }
  }, [key, listing.id])

  if (result.key !== key || !result.data) {
    return (
      <section className={card}>
        <p role="status" className="text-sm text-muted">
          {result.key === key ? text.error : text.loading}
        </p>
      </section>
    )
  }

  const { data } = result
  const crop = t.categories[data.search] ?? data.search
  const unit = t.units[data.market.unit] ?? data.market.unit
  const { price, quality } = data.factors
  const priceText =
    price === 0
      ? text.priceTooHigh(data.market.percentAbove)
      : price < 1
        ? text.priceHigh(data.market.percentAbove)
        : data.market.average
          ? text.priceFair(data.market.average.toLocaleString('en-IN'), unit)
          : text.priceUnknown
  const checks = [
    { ok: price === 1, text: priceText },
    { ok: quality === 1, text: quality === 1 ? text.qualityGood : text.qualityLow },
  ]
  const place = (n) => (n ? text.place(n, data.total) : '–')

  return (
    <section className={card} aria-labelledby="boost-preview">
      <h2 id="boost-preview" className="font-semibold text-foreground">
        {text.title}
      </h2>
      <p className="mt-1 text-sm text-muted">{text.intro(crop, data.district)}</p>
      <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
        <div className="rounded-2xl bg-[#f3f5f3] p-3">
          <p className="text-xs text-muted">{text.now}</p>
          <p className="text-xl font-bold text-foreground">{place(data.placeWithout)}</p>
        </div>
        <ArrowRight className="size-5 text-amber-500" aria-hidden="true" />
        <div className="rounded-2xl bg-amber-50 p-3 ring-1 ring-amber-200">
          <p className="text-xs text-amber-800">{text.withBoost}</p>
          <p className="text-xl font-bold text-amber-600">{place(data.placeWith)}</p>
        </div>
      </div>
      <p className="mt-4 text-sm font-semibold text-amber-700">{text.bonus(Number(data.bonus.toFixed(1)), data.maxBonus)}</p>
      <ul className="mt-2 space-y-1.5">
        {checks.map(({ ok, text: line }) => (
          <li key={line} className="flex items-start gap-2 text-sm text-foreground">
            {ok ? (
              <CircleCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            ) : (
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
            )}
            {line}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">{text.note}</p>
    </section>
  )
}

// Plans and prices come from the server (BOOST_PLANS, BOOST_PRICES), the same ones it charges.
function PlanList({ t, plans, status, plan, onChoose, disabled }) {
  return (
    <fieldset disabled={disabled} className="disabled:opacity-50">
      <legend className="mb-4 font-semibold text-foreground">{t.boost.choosePlan}</legend>
      <div className="space-y-4">
        {plans.length === 0 && <p className="text-sm text-muted">{status === 'error' ? t.boost.plansError : t.explore.loading}</p>}
        {plans.map(({ id, hours, price }) => {
          const selected = plan === id
          const { name, text } = t.boost.plans[id]
          return (
            <label
              key={id}
              className={`flex cursor-pointer items-center gap-4 rounded-2xl border bg-white p-5 shadow-sm transition duration-300 has-focus-visible:ring-2 has-focus-visible:ring-amber-500 has-disabled:cursor-not-allowed ${
                selected ? 'border-amber-500 ring-2 ring-amber-500/20' : 'border-card-line hover:-translate-y-0.5 hover:border-amber-300 hover:shadow-md'
              }`}
            >
              <input type="radio" name="plan" value={id} checked={selected} onChange={() => onChoose(id)} className="sr-only" />
              <span
                className={`grid size-12 shrink-0 place-items-center rounded-full transition ${selected ? 'animate-pop bg-amber-500 text-white' : 'bg-amber-100 text-amber-500'}`}
              >
                {selected ? <Check className="size-5" aria-hidden="true" /> : <Star className="size-5" aria-hidden="true" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-foreground">{name}</span>
                <span className="block text-sm text-muted">{text(hours)}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-xl font-bold text-amber-600">₹{price}</span>
                <span className="block text-xs text-muted">{t.boost.hours(hours)}</span>
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

function Success({ t, done, onAgain }) {
  return (
    <section className={`${card} animate-fade-up py-10 text-center`} role="status">
      <span className="mx-auto grid size-16 animate-pop place-items-center rounded-full bg-amber-100 text-amber-500">
        <CircleCheck className="size-8" aria-hidden="true" />
      </span>
      <h2 className="mt-4 text-xl font-bold text-foreground">{t.boost.successTitle}</h2>
      <p className="mt-2 text-muted">{t.boost.successText(done.title, formatTime(done.until, t.locale))}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link
          to="/my-listings"
          className="shine flex h-11 items-center rounded-full bg-amber-500 px-6 font-semibold text-white shadow-md shadow-amber-500/20 transition hover:bg-amber-600"
        >
          {t.boost.viewListings}
        </Link>
        <button type="button" onClick={onAgain} className="h-11 rounded-full border-2 border-amber-200 px-6 font-medium text-foreground transition hover:border-amber-400">
          {t.boost.boostAnother}
        </button>
      </div>
    </section>
  )
}

function BoostPage({ account }) {
  const t = useT()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  // Only live listings can be boosted.
  const { listings, status, reload } = useMyListings(account)
  const mine = listings.filter((listing) => listing.status === 'active')
  // ?for=<id> (not ?listing=, which opens the listing pop-up on any page)
  const [listingId, setListingId] = useState(params.get('for'))
  const [plan, setPlan] = useState(null)
  const [done, setDone] = useState(null)
  // What went wrong (e.g. boost_same_crop), or why nothing happened (checkout closed, payment declined).
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)
  const payments = usePaymentConfig()

  // The listing from the link, else the newest one.
  const selected = mine.find(({ id }) => id === listingId) ?? mine[0]
  const chosen = payments.boostPlans.find(({ id }) => id === plan)

  async function handleBoost() {
    if (busy) return
    setBusy(true)
    setMessage(null)
    try {
      const label = `${t.boost.plans[chosen.id].name} · ${listingTitle(selected, t.categories[selected.category])}`
      const outcome = await pay({ kind: 'boost', item: chosen.id, listingId: Number(selected.id) }, { label })
      if (outcome.status === 'paid') {
        setDone({ title: listingTitle(selected, t.categories[selected.category]), until: outcome.payment.result.until })
        setPlan(null)
        window.scrollTo({ top: 0, behavior: 'smooth' })
      } else {
        setMessage(paymentMessage(t, outcome))
      }
      if (outcome.status === 'paid' || outcome.status === 'refunded') reload()
    } catch (error) {
      setMessage(paymentMessage(t, error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8f8f6] pb-32">
      <div className="border-b border-card-line bg-white">
        <div className="mx-auto flex h-16 max-w-2xl items-center gap-4 px-4">
          <button
            type="button"
            onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/'))}
            aria-label={t.common.back}
            className="-ml-2 grid size-10 place-items-center rounded-full text-foreground transition hover:bg-[#f3f5f3]"
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
          </button>
          <p className="text-lg font-medium text-foreground">{t.common.boostPlans}</p>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-4 pt-6">
        <div className="animate-fade-up text-center">
          <span className="mx-auto grid size-16 place-items-center rounded-full bg-amber-100 text-amber-500">
            <Zap className="size-8" aria-hidden="true" />
          </span>
          <h1 className="mt-5 text-3xl font-bold tracking-tight text-foreground">{t.boost.heading}</h1>
          <p className="mt-2 text-muted">{t.boost.subtitle}</p>
        </div>

        <div className="stagger mt-8 space-y-6">
          {done ? <Success t={t} done={done} onAgain={() => setDone(null)} /> : <Benefits t={t} />}

          {mine.length === 0 && status !== 'ready' ? (
            <ListingsStatus status={status} onRetry={reload} />
          ) : mine.length > 0 ? (
            <>
              <ListingPicker t={t} mine={mine} selected={selected} onSelect={setListingId} />
              <BoostPreview t={t} listing={selected} />
            </>
          ) : (
            <section className={`${card} text-center`}>
              <p className="text-muted">{t.boost.noListings}</p>
              <Link
                to="/sell"
                className="shine mt-4 inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 font-medium text-white shadow-md shadow-primary/20 transition hover:bg-primary/90"
              >
                <Plus className="size-4" aria-hidden="true" />
                {t.boost.addListing}
              </Link>
            </section>
          )}

          <PlanList t={t} plans={payments.boostPlans} status={payments.status} plan={plan} onChoose={setPlan} disabled={mine.length === 0} />
        </div>
      </div>

      {chosen && selected && (
        <div className="fixed inset-x-0 bottom-0 z-30 animate-[fade-up_0.25s_ease-out] border-t border-card-line bg-white/95 shadow-[0_-8px_30px_rgb(0_0_0/0.06)] backdrop-blur">
          <div className="mx-auto max-w-2xl px-4 py-3">
            <div className="flex items-center gap-4">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-foreground">{listingTitle(selected, t.categories[selected.category])}</p>
                <p className="text-sm text-muted">{t.boost.summary(t.boost.plans[chosen.id].name, chosen.hours)}</p>
              </div>
              <button
                type="button"
                onClick={handleBoost}
                disabled={busy || !payments.available}
                className="shine disabled:opacity-60 flex h-12 shrink-0 items-center gap-2 rounded-full bg-amber-500 px-6 font-semibold text-white shadow-lg shadow-amber-500/25 transition hover:-translate-y-0.5 hover:bg-amber-600"
              >
                <Zap className="size-4" aria-hidden="true" />
                {t.boost.boostFor(chosen.price)}
              </button>
            </div>
            <p className="mt-2 text-xs text-muted">{payments.testMode ? t.pay.testNote : payments.available ? t.pay.secureNote : t.pay.unavailable}</p>
            {message && (
              <p role="alert" className="mt-1 text-sm text-red-600">
                {message}
              </p>
            )}
          </div>
        </div>
      )}
    </main>
  )
}

export default BoostPage
