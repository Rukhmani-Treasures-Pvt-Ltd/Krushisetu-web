import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronDown, ImageIcon, LoaderCircle, LocateFixed, Sparkles, Upload, X } from 'lucide-react'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import PlaceSelect from '../../components/PlaceSelect.jsx'
import { deliveryOptions, findUnit, grades, sellCategories, units, unitsIn } from '../../data/sellOptions.js'
import { publishListing, suggestPrice, useMyListings } from '../../lib/cropListings.js'
import { useT } from '../../lib/i18n.js'
import { compressPhoto, isPhoto } from '../../lib/images.js'
import { stateOptions } from '../../lib/indianStates.js'
import { changePlace } from '../../lib/places.js'

const STEPS = 6
const MAX_PHOTOS = 5
// `photos` items are { id, url } (already uploaded) or { blob, url } (new, not uploaded yet; url is null
// when this browser can't show the format, e.g. HEIC). The server saves every photo as WebP.
const emptyDraft = {
  photos: [],
  category: '',
  variety: '',
  grade: '',
  quantity: '',
  unit: 'quintal',
  price: '',
  // What the price is for; empty until the farmer picks one, and then it follows the quantity unit.
  priceUnit: '',
  negotiable: true,
  // Where the crop is, filled in from the farmer's profile. Buyers see taluka, district and state, never the village.
  state: '',
  district: '',
  taluka: '',
  delivery: '',
  description: '',
}

// What each step needs before the farmer can move on.
const stepDone = [
  (draft) => draft.photos.length > 0,
  (draft) => Boolean(draft.category),
  (draft) => Boolean(draft.variety.trim() && draft.grade),
  (draft) => Number(draft.quantity) > 0,
  (draft) => Number(draft.price) > 0,
  (draft) => Boolean(draft.state && draft.district.trim() && draft.delivery),
]

const input =
  'h-14 w-full rounded-full border-2 border-card-line bg-white px-6 text-foreground outline-none transition placeholder:text-muted focus:border-primary'
const label = 'mb-2 block text-sm font-medium text-foreground'
const nextButton =
  'shine flex h-14 flex-1 items-center justify-center gap-2 rounded-full bg-primary font-medium text-white shadow-lg shadow-primary/20 transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-primary/50 disabled:shadow-none'
const backButton =
  'flex h-14 flex-1 items-center justify-center gap-2 rounded-full border-2 border-primary/20 bg-white font-medium text-foreground transition hover:border-primary/50 hover:bg-primary-soft/40'
const choice = (selected) =>
  `relative flex cursor-pointer items-center border-2 transition has-focus-visible:ring-2 has-focus-visible:ring-primary/40 ${selected ? 'border-primary bg-primary-soft/60' : 'border-card-line bg-white hover:border-primary/40'}`

// Numbers typed into the quantity and price boxes: digits and one decimal point.
const toNumberText = (value) =>
  value
    .replace(/[^\d.]/g, '')
    .replace(/(\..*)\./g, '$1')
    .slice(0, 9)

const fromListing = (listing) => ({
  photos: listing.photoItems,
  category: listing.category,
  variety: listing.variety,
  grade: listing.grade,
  quantity: String(listing.quantity),
  unit: listing.unit,
  price: String(listing.price),
  priceUnit: listing.priceUnit ?? listing.unit,
  negotiable: listing.negotiable,
  state: listing.state ?? '',
  district: listing.district ?? '',
  taluka: listing.taluka ?? '',
  delivery: listing.delivery,
  description: listing.description,
})

const rupees = (amount) => `₹${amount.toLocaleString('en-IN')}`
// The place from the farmer's profile (no village).
const profilePlace = (account) => ({ state: account.state ?? '', district: account.district ?? '', taluka: account.taluka ?? '' })
const priceUnitOf = (draft) => draft.priceUnit || draft.unit

function StepHeading({ title, text }) {
  return (
    <div className="mb-8 text-center">
      <h2 className="text-2xl font-bold tracking-tight text-foreground">{title}</h2>
      <p className="mt-2 text-muted">{text}</p>
    </div>
  )
}

function PhotosStep({ t, photos, setPhotos }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null) // a key of t.sell, so it follows the language
  const [dragging, setDragging] = useState(false)

  async function add(fileList) {
    const files = [...fileList]
    const images = files.filter(isPhoto)
    const room = MAX_PHOTOS - photos.length
    setError(images.length < files.length ? 'onlyPhotos' : images.length > room ? 'maxPhotos' : null)
    if (!images.length || room <= 0) return
    setBusy(true)
    try {
      const added = await Promise.all(images.slice(0, room).map((file) => compressPhoto(file)))
      setPhotos((current) => [...current, ...added].slice(0, MAX_PHOTOS))
    } catch {
      setError('photoError')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <StepHeading title={t.sell.photosTitle} text={t.sell.photosText} />
      <div className="flex flex-wrap justify-center gap-4">
        {photos.map((photo, i) => (
          <div key={photo.id ?? (photo.url?.slice(-40) ?? photo.blob.name) + i} className="relative size-36 animate-pop overflow-hidden rounded-3xl shadow-md">
            {photo.url ? (
              <img src={photo.url} alt={t.sell.photoAlt(i + 1)} className="size-full object-cover" />
            ) : (
              <div className="flex size-full flex-col items-center justify-center gap-1 bg-primary-soft/50 text-sm font-semibold text-primary">
                <ImageIcon className="size-8" aria-hidden="true" />
                {t.sell.photoAlt(i + 1)}
              </div>
            )}
            {i === 0 && <span className="absolute bottom-2 left-2 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white">{t.sell.cover}</span>}
            <button
              type="button"
              aria-label={t.sell.removePhoto(i + 1)}
              onClick={() => setPhotos((current) => current.filter((_, index) => index !== i))}
              className="absolute top-2 right-2 grid size-7 place-items-center rounded-full bg-red-500 text-white shadow transition hover:scale-110 hover:bg-red-600"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        ))}

        {photos.length < MAX_PHOTOS && (
          <label
            onDragOver={(event) => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault()
              setDragging(false)
              add(event.dataTransfer.files)
            }}
            className={`flex size-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed p-2 text-center text-sm text-muted transition focus-within:ring-2 focus-within:ring-primary/40 hover:border-primary hover:bg-primary-soft/40 hover:text-primary ${dragging ? 'border-primary bg-primary-soft/60 text-primary' : 'border-card-line'}`}
          >
            {busy ? <LoaderCircle className="size-6 animate-spin" aria-hidden="true" /> : <Upload className="size-6" aria-hidden="true" />}
            {busy ? t.sell.adding : t.sell.addPhoto}
            <input
              type="file"
              accept="image/*,.heic,.heif"
              multiple
              disabled={busy}
              onChange={(event) => {
                add(event.target.files)
                event.target.value = ''
              }}
              className="sr-only"
            />
          </label>
        )}
      </div>
      <p className="mt-4 text-center text-xs text-muted">{t.sell.photoCount(photos.length, MAX_PHOTOS)}</p>
      {error && (
        <p role="alert" className="mt-2 text-center text-sm text-red-600">
          {error === 'maxPhotos' ? t.sell.maxPhotos(MAX_PHOTOS) : t.sell[error]}
        </p>
      )}
    </>
  )
}

function CategoryStep({ t, draft, update }) {
  return (
    <>
      <StepHeading title={t.sell.categoryTitle} text={t.sell.categoryText} />
      <fieldset>
        <legend className="sr-only">{t.sell.categoryLegend}</legend>
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {sellCategories.map(({ id }) => {
            const selected = draft.category === id
            return (
              <label key={id} className={`h-14 rounded-full px-5 font-medium text-foreground sm:h-16 sm:px-6 ${choice(selected)}`}>
                <input type="radio" name="category" value={id} checked={selected} onChange={() => update({ category: id })} className="sr-only" />
                {t.categories[id]}
                {selected && <Check className="ml-auto size-4 animate-pop text-primary" aria-hidden="true" />}
              </label>
            )
          })}
        </div>
      </fieldset>
    </>
  )
}

function VarietyStep({ t, draft, update }) {
  return (
    <>
      <StepHeading title={t.sell.varietyTitle} text={t.sell.varietyText} />
      <label htmlFor="variety" className={label}>
        {t.sell.varietyLabel}
      </label>
      <input
        id="variety"
        value={draft.variety}
        onChange={(event) => update({ variety: event.target.value })}
        placeholder={t.placeholders[draft.category]}
        maxLength={60}
        className={input}
      />
      <fieldset className="mt-6">
        <legend className={label}>{t.sell.grade}</legend>
        <div className="grid grid-cols-4 gap-2 sm:gap-3">
          {grades.map((grade) => {
            const selected = draft.grade === grade
            return (
              <label key={grade} className={`h-14 justify-center rounded-full text-sm font-medium text-foreground sm:text-base ${choice(selected)}`}>
                <input type="radio" name="grade" value={grade} checked={selected} onChange={() => update({ grade })} className="sr-only" />
                {t.grades[grade]}
              </label>
            )
          })}
        </div>
      </fieldset>
    </>
  )
}

function QuantityStep({ t, draft, update }) {
  return (
    <>
      <StepHeading title={t.sell.quantityTitle} text={t.sell.quantityText} />
      <label htmlFor="quantity" className={label}>
        {t.sell.quantityLabel}
      </label>
      <input
        id="quantity"
        inputMode="decimal"
        value={draft.quantity}
        onChange={(event) => update({ quantity: toNumberText(event.target.value) })}
        placeholder="0"
        className={`${input} h-20 text-center text-3xl font-bold`}
      />
      <label htmlFor="unit" className="sr-only">
        {t.sell.unit}
      </label>
      <select id="unit" value={draft.unit} onChange={(event) => update({ unit: event.target.value })} className={`${input} mt-4 cursor-pointer`}>
        {units.map(({ id }) => (
          <option key={id} value={id}>
            {t.units[id]}
          </option>
        ))}
      </select>
    </>
  )
}

function PriceStep({ t, draft, update, editId }) {
  const [hint, setHint] = useState(undefined)
  const [checking, setChecking] = useState(false)
  const priceUnitId = findUnit(priceUnitOf(draft)).id
  const unit = t.units[priceUnitId]
  const quantityUnit = t.units[findUnit(draft.unit).id]
  // The total only when the quantity can be counted in the price unit (both weights, or both pieces).
  const perQuantityUnit = unitsIn(draft.unit, priceUnitId)
  const total = perQuantityUnit === null ? 0 : Number(draft.price) * Number(draft.quantity) * perQuantityUnit

  async function suggest() {
    setChecking(true)
    const result = await suggestPrice({ ...draft, unit: priceUnitId }, editId)
    setChecking(false)
    setHint(result)
    if (result?.count) update({ price: String(result.average) })
  }

  function choosePriceUnit(id) {
    if (id === priceUnitId) return
    update({ priceUnit: id })
    setHint(undefined) // the hint was for the other unit
  }

  return (
    <>
      <StepHeading title={t.sell.priceTitle} text={t.sell.pricePer(unit)} />
      <fieldset className="mb-5">
        <legend className={label}>{t.sell.priceUnit}</legend>
        <div className="flex flex-wrap gap-2">
          {units.map(({ id }) => {
            const selected = id === priceUnitId
            return (
              <label key={id} className={`h-11 rounded-full px-4 text-sm font-medium text-foreground ${choice(selected)}`}>
                <input type="radio" name="price-unit" value={id} checked={selected} onChange={() => choosePriceUnit(id)} className="sr-only" />
                {selected && <Check className="mr-1.5 size-4 animate-pop text-primary" aria-hidden="true" />}
                {t.units[id]}
              </label>
            )
          })}
        </div>
      </fieldset>
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-6 -translate-y-1/2 text-2xl text-muted">₹</span>
        <input
          inputMode="decimal"
          aria-label={t.sell.priceLabel(unit)}
          value={draft.price}
          onChange={(event) => update({ price: toNumberText(event.target.value) })}
          placeholder="0"
          className={`${input} h-20 px-14 text-center text-3xl font-bold`}
        />
      </div>
      <button type="button" onClick={suggest} disabled={checking} className={`${backButton} mt-4 h-12 w-full px-4 text-sm disabled:opacity-60`}>
        {checking ? (
          <LoaderCircle className="size-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
        ) : (
          <Sparkles className="size-4 shrink-0 text-primary" aria-hidden="true" />
        )}
        {t.sell.suggest}
      </button>
      <div aria-live="polite">
        {hint !== undefined && (
          <p className="mt-3 animate-fade-up rounded-2xl bg-primary-soft/60 px-4 py-3 text-sm text-foreground">
            {hint?.count
              ? t.sell.hintFound(hint.count, hint.low === hint.high ? rupees(hint.low) : `${rupees(hint.low)} – ${rupees(hint.high)}`, unit)
              : t.sell.hintNone}
          </p>
        )}
      </div>

      {total > 0 && (
        <p className="mt-6 text-center text-sm text-muted">
          {t.sell.totalValue} <strong className="text-foreground">{t.sell.totalFor(rupees(Math.round(total)), draft.quantity, quantityUnit)}</strong>
        </p>
      )}

      <div className="mt-8 flex items-center justify-between gap-4">
        <span id="negotiable-label" className="text-xl font-bold text-foreground">
          {t.common.negotiable}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={draft.negotiable}
          aria-labelledby="negotiable-label"
          onClick={() => update({ negotiable: !draft.negotiable })}
          className={`relative h-7 w-12 shrink-0 rounded-full transition ${draft.negotiable ? 'bg-primary' : 'bg-card-line'}`}
        >
          <span className={`absolute top-1 left-1 size-5 rounded-full bg-white shadow transition ${draft.negotiable ? 'translate-x-5' : ''}`} />
        </button>
      </div>
    </>
  )
}

function LocationStep({ t, draft, update, account }) {
  const mine = profilePlace(account)
  const isMine = mine.state === draft.state && mine.district === draft.district && mine.taluka === draft.taluka
  // Changing the state empties the district and taluka, and a new district empties the taluka.
  const setPlace = (level) => (value) => update(changePlace({ state: draft.state, district: draft.district, taluka: draft.taluka }, level, value))

  return (
    <>
      <StepHeading title={t.sell.locationTitle} text={t.sell.locationText} />
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-foreground">{t.sell.pickupLabel}</span>
        {!isMine && mine.district && (
          <button type="button" onClick={() => update(mine)} className="flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
            <LocateFixed className="size-4" aria-hidden="true" />
            {t.sell.useRegistered}
          </button>
        )}
      </div>
      <div className="space-y-3">
        <div className="relative">
          <label htmlFor="sell-state" className="sr-only">
            {t.form.state}
          </label>
          <select
            id="sell-state"
            value={draft.state}
            onChange={(event) => setPlace('state')(event.target.value)}
            className={`${input} cursor-pointer appearance-none pr-12 ${draft.state ? '' : 'text-muted'}`}
          >
            <option value="" disabled>
              {t.form.statePlaceholder}
            </option>
            {stateOptions(t).map(({ value, label: name }) => (
              <option key={value} value={value} className="text-foreground">
                {name}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute top-1/2 right-5 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="sell-district" className="mb-1 block pl-5 text-xs text-muted">
              {t.form.district}
            </label>
            <PlaceSelect id="sell-district" level="district" place={draft} onChange={setPlace('district')} required chevron className={input} />
          </div>
          <div>
            <label htmlFor="sell-taluka" className="mb-1 block pl-5 text-xs text-muted">
              {t.form.taluka}
            </label>
            <PlaceSelect id="sell-taluka" level="taluka" place={draft} onChange={setPlace('taluka')} chevron className={input} />
          </div>
        </div>
      </div>
      <p className="mt-2 pl-5 text-xs text-muted">{t.sell.placeNote}</p>

      <fieldset className="mt-6">
        <legend className={label}>{t.sell.deliveryLabel}</legend>
        <div className="space-y-3">
          {deliveryOptions.map(({ id, icon: Icon }) => {
            const selected = draft.delivery === id
            return (
              <label key={id} className={`gap-4 rounded-[28px] px-5 py-3.5 ${choice(selected)}`}>
                <input type="radio" name="delivery" value={id} checked={selected} onChange={() => update({ delivery: id })} className="sr-only" />
                <span className={`grid size-10 shrink-0 place-items-center rounded-full transition ${selected ? 'bg-primary text-white' : 'bg-[#f3f5f3] text-muted'}`}>
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span>
                  <span className="block font-medium text-foreground">{t.delivery[id].label}</span>
                  <span className="block text-xs text-muted">{t.delivery[id].text}</span>
                </span>
                {selected && <Check className="ml-auto size-5 shrink-0 animate-pop text-primary" aria-hidden="true" />}
              </label>
            )
          })}
        </div>
      </fieldset>

      <label htmlFor="description" className={`${label} mt-6`}>
        {t.sell.descriptionLabel}
      </label>
      <textarea
        id="description"
        rows={4}
        maxLength={500}
        value={draft.description}
        onChange={(event) => update({ description: event.target.value })}
        placeholder={t.sell.descriptionPlaceholder}
        className="w-full resize-none rounded-3xl border-2 border-card-line bg-white px-5 py-4 text-foreground outline-none transition placeholder:text-muted focus:border-primary"
      />
      <p className="mt-1 text-right text-xs text-muted">{draft.description.length}/500</p>
    </>
  )
}

// Six-step "Sell Your Crop" wizard. `?step=` keeps the browser back button working;
// `?edit=<id>` opens one of the farmer's listings for editing.
function SellPage({ account }) {
  const [params] = useSearchParams()
  const editId = params.get('edit')
  const { listings, status } = useMyListings(editId ? account : null)
  if (!editId) return <SellForm account={account} original={null} />
  const original = listings.find((listing) => listing.id === editId)
  if (!original) return status === 'ready' || status === 'error' ? <Navigate to="/my-listings" replace /> : null
  return <SellForm key={editId} account={account} original={original} />
}

function SellForm({ account, original }) {
  const t = useT()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [draft, setDraft] = useState(() => (original ? fromListing(original) : { ...emptyDraft, ...profilePlace(account) }))
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null) // a key of t.sell.errors

  // Never show a step whose earlier steps are unfinished (e.g. after a page refresh).
  const firstUnfinished = stepDone.findIndex((done) => !done(draft)) + 1 || STEPS
  const step = Math.min(Math.max(Number(params.get('step')) || 1, 1), firstUnfinished)
  const canContinue = stepDone[step - 1](draft)
  const update = (patch) => setDraft((current) => ({ ...current, ...patch }))

  function goToStep(next, options) {
    const nextParams = new URLSearchParams(params)
    nextParams.set('step', next)
    setParams(nextParams, options)
  }

  function back() {
    if (step === 1) navigate(original ? '/my-listings' : '/')
    else if (location.state?.wizard) navigate(-1)
    else goToStep(step - 1, { replace: true })
  }

  async function submit(event) {
    event.preventDefault()
    if (!canContinue || saving) return
    if (step < STEPS) return goToStep(step + 1, { state: { wizard: true } })

    setSaving(true)
    setSaveError(null)
    try {
      const listing = await publishListing(draft, original)
      navigate(`/sell/published/${listing.id}${original ? '?updated' : ''}`, { replace: true })
    } catch (error) {
      setSaving(false)
      setSaveError(error.code in t.sell.errors ? error.code : error.code === 'server_error' ? 'server' : 'invalid')
    }
  }

  const props = { t, draft, update }

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#fbfcfb]">
      <div className="border-b border-card-line bg-white">
        <div className="mx-auto max-w-screen-2xl px-4 pt-5 pb-5">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <button
              type="button"
              onClick={back}
              aria-label={step === 1 ? t.sell.leave : t.sell.previousStep}
              className="grid size-10 place-items-center rounded-full text-foreground transition hover:bg-primary-soft hover:text-primary"
            >
              <ArrowLeft className="size-5" aria-hidden="true" />
            </button>
            <h1 className="text-base font-semibold text-foreground sm:text-lg">{original ? t.sell.editTitle : t.sell.title}</h1>
            <p className="justify-self-end text-sm text-muted">{t.sell.step(step, STEPS)}</p>
          </div>
          <div
            role="progressbar"
            aria-label={t.sell.progress}
            aria-valuemin={1}
            aria-valuemax={STEPS}
            aria-valuenow={step}
            className="mt-4 h-1.5 overflow-hidden rounded-full bg-primary-soft"
          >
            <div className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out" style={{ width: `${(step / STEPS) * 100}%` }} />
          </div>
        </div>
      </div>

      <form key={step} onSubmit={submit} noValidate className="mx-auto max-w-xl animate-fade-up px-4 py-10">
        {step === 1 && <PhotosStep t={t} photos={draft.photos} setPhotos={(change) => setDraft((current) => ({ ...current, photos: change(current.photos) }))} />}
        {step === 2 && <CategoryStep {...props} />}
        {step === 3 && <VarietyStep {...props} />}
        {step === 4 && <QuantityStep {...props} />}
        {step === 5 && <PriceStep {...props} editId={original?.id} />}
        {step === 6 && <LocationStep {...props} account={account} />}

        {saveError && step === STEPS && (
          <p role="alert" className="mt-6 text-center text-sm text-red-600">
            {t.sell.errors[saveError]}
          </p>
        )}

        <div className="mt-8 flex gap-4">
          {step > 1 && (
            <button type="button" onClick={back} className={backButton}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              {t.common.back}
            </button>
          )}
          <button type="submit" disabled={!canContinue || saving} className={nextButton}>
            {saving ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                {t.sell.saving}
              </>
            ) : step < STEPS ? (
              <>
                {t.sell.continue}
                <ArrowRight className="size-4" aria-hidden="true" />
              </>
            ) : (
              <>
                <Check className="size-4" aria-hidden="true" />
                {original ? t.sell.saveChanges : t.sell.publish}
              </>
            )}
          </button>
        </div>
      </form>
    </main>
  )
}

export default SellPage
