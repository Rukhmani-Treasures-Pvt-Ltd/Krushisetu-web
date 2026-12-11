import { useState } from 'react'
import { CircleCheck, LoaderCircle, Send, ShieldCheck } from 'lucide-react'
import { useParams } from 'react-router'
import { BackLink, LoadState, PersonLine, RequirementSummary } from '../../components/RequirementParts.jsx'
import { listingTitle } from '../../data/sellOptions.js'
import { useMyListings } from '../../lib/cropListings.js'
import { useT } from '../../lib/i18n.js'
import { errorKey, panel, sendOffer, useApiData, withdrawOffer } from '../../lib/requirements.js'

const input =
  'h-12 w-full rounded-2xl border-2 border-card-line bg-white px-4 text-foreground outline-none transition placeholder:text-muted focus:border-primary'
const label = 'mb-1.5 block text-sm font-medium text-foreground'
const numberText = (value) => value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1')

// /requirements/:id for farmers: the buyer's need and the farmer's offer.
function FarmerRequirementPage({ account }) {
  const { id } = useParams()
  const t = useT()
  const { status, data, error, reload, replace } = useApiData(`/requirements/${id}/`)

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8faf8]">
      <div className="mx-auto max-w-3xl px-4 py-8 md:py-10">
        <BackLink to="/requirements" label={t.req.offer.back} />
        <div className="mt-4 space-y-6">
          {status !== 'ready' ? (
            <LoadState t={t} status={status} onRetry={reload} notFound={error?.status === 404} />
          ) : (
            <>
              <RequirementSummary t={t} requirement={data}>
                <div className="mt-5 border-t border-card-line pt-4">
                  <p className="mb-2 text-xs font-medium text-muted">{t.req.offer.buyer}</p>
                  <PersonLine t={t} person={data.buyer} />
                </div>
              </RequirementSummary>
              <OfferForm key={data.id} t={t} account={account} requirement={data} onSaved={replace} />
            </>
          )}
        </div>
      </div>
    </main>
  )
}

function OfferForm({ t, account, requirement, onSaved }) {
  const text = t.req.offer
  const mine = requirement.myOffer
  const active = mine?.status === 'active'
  const { listings } = useMyListings(account)
  const live = listings.filter((listing) => listing.status === 'active')
  const [offer, setOffer] = useState(() => ({
    price: active ? String(mine.price) : requirement.price ? String(requirement.price) : '',
    quantity: active ? String(mine.quantity) : String(requirement.quantity),
    message: active ? mine.message : '',
    listingId: active && mine.listing ? String(mine.listing.id) : '',
  }))
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null) // 'sent' | 'updated'
  const [failed, setFailed] = useState(null)
  const unit = t.units[requirement.unit]
  const ready = Number(offer.price) > 0 && Number(offer.quantity) > 0
  const set = (key, clean = (v) => v) => (event) => setOffer((o) => ({ ...o, [key]: clean(event.target.value) }))

  if (requirement.status !== 'open')
    return <p className={`text-sm text-muted ${panel}`}>{mine ? text.closedNote : t.req.notFound}</p>

  async function run(action, after) {
    setBusy(true)
    setFailed(null)
    setDone(null)
    try {
      onSaved(await action())
      setDone(after)
    } catch (error) {
      setFailed(errorKey(error, t.req.errors))
    } finally {
      setBusy(false)
    }
  }

  function submit(event) {
    event.preventDefault()
    if (ready && !busy) run(() => sendOffer(requirement.id, offer), active ? 'updated' : 'sent')
  }

  return (
    <form onSubmit={submit} noValidate className={panel}>
      <h2 className="text-xl font-semibold tracking-tight text-foreground">{active ? text.yourTitle : text.sendTitle}</h2>
      {mine && !active && <p className="mt-2 rounded-2xl bg-slate-50 p-3 text-sm text-slate-600">{text.withdrawnNote}</p>}
      <p className="mt-2 flex gap-1.5 text-xs text-muted">
        <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
        {text.privacy}
      </p>

      <div className="mt-5 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="offer-price" className={label}>
              {text.price(unit)}
            </label>
            <input id="offer-price" inputMode="decimal" value={offer.price} onChange={set('price', numberText)} required className={input} />
          </div>
          <div>
            <label htmlFor="offer-quantity" className={label}>
              {text.quantity(unit)}
            </label>
            <input id="offer-quantity" inputMode="decimal" value={offer.quantity} onChange={set('quantity', numberText)} required className={input} />
          </div>
        </div>
        {live.length > 0 && (
          <div>
            <label htmlFor="offer-listing" className={label}>
              {text.listing}
            </label>
            <select id="offer-listing" value={offer.listingId} onChange={set('listingId')} className={input}>
              <option value="">{text.noListing}</option>
              {live.map((listing) => (
                <option key={listing.id} value={listing.id}>
                  {listingTitle(listing, t.categories[listing.category])}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label htmlFor="offer-message" className={label}>
            {text.message}
          </label>
          <textarea
            id="offer-message"
            value={offer.message}
            onChange={set('message')}
            maxLength={300}
            rows={3}
            placeholder={text.messagePlaceholder}
            className="w-full rounded-2xl border-2 border-card-line bg-white px-4 py-3 text-foreground outline-none transition placeholder:text-muted focus:border-primary"
          />
        </div>
      </div>

      {done && (
        <p role="status" className="mt-4 flex items-center gap-2 rounded-2xl bg-primary-soft p-3 text-sm font-medium text-primary-dark">
          <CircleCheck className="size-4" aria-hidden="true" />
          {text[done]}
        </p>
      )}
      {failed && (
        <p role="alert" className="mt-4 text-sm text-red-600">
          {t.req.errors[failed]}
        </p>
      )}
      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={!ready || busy}
          className="shine flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-6 font-semibold text-white shadow-lg shadow-primary/20 transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-primary/50 disabled:shadow-none"
        >
          {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
          {active ? text.update : text.send}
        </button>
        {active && (
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => withdrawOffer(requirement.id), null)}
            className="flex h-12 items-center justify-center rounded-full border-2 border-red-100 bg-white px-5 text-sm font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-60"
          >
            {text.withdraw}
          </button>
        )}
      </div>
    </form>
  )
}

export default FarmerRequirementPage
