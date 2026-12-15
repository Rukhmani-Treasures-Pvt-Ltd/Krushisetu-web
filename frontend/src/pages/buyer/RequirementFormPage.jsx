import { useState } from 'react'
import { Check, LoaderCircle } from 'lucide-react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import PlaceSelect from '../../components/PlaceSelect.jsx'
import { BackLink, LoadState } from '../../components/RequirementParts.jsx'
import { sellCategories, units } from '../../data/sellOptions.js'
import { useT } from '../../lib/i18n.js'
import { stateOptions } from '../../lib/indianStates.js'
import { changePlace } from '../../lib/places.js'
import { dayText, errorKey, panel, postRequirement, saveRequirement, useApiData } from '../../lib/requirements.js'

const input =
  'h-12 w-full rounded-2xl border-2 border-card-line bg-white px-4 text-foreground outline-none transition placeholder:text-muted focus:border-primary'
const label = 'mb-1.5 block text-sm font-medium text-foreground'

// Digits and one decimal point.
const numberText = (value) => value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1')

function draftFrom(requirement, account, start = {}) {
  if (!requirement)
    return {
      category: sellCategories.some(({ id }) => id === start.category) ? start.category : '',
      variety: (start.variety ?? '').slice(0, 60),
      quantity: '', unit: 'quintal', price: '', neededBy: dayText(7),
      state: account.state ?? '', district: account.district ?? '', note: '',
    }
  return {
    category: requirement.category, variety: requirement.variety, quantity: String(requirement.quantity), unit: requirement.unit,
    price: requirement.price == null ? '' : String(requirement.price), neededBy: requirement.neededBy,
    state: requirement.state, district: requirement.district, note: requirement.note,
  }
}

// /requirements/new and /requirements/:id/edit (buyers).
function RequirementFormPage({ account }) {
  const { id } = useParams()
  const t = useT()
  const existing = useApiData(id ? `/requirements/${id}/` : null)
  if (id && existing.status !== 'ready')
    return (
      <main className="mx-auto min-h-[calc(100svh-4rem)] max-w-xl px-4 py-10">
        <LoadState t={t} status={existing.status} onRetry={existing.reload} notFound={existing.error?.status === 404} />
      </main>
    )
  return <RequirementForm key={id ?? 'new'} account={account} original={id ? existing.data : null} />
}

function RequirementForm({ account, original }) {
  const t = useT()
  const text = t.req.form
  const navigate = useNavigate()
  // A search that found nothing (Algorithm 8) links here with ?category=&variety= to start the form.
  const [params] = useSearchParams()
  const [draft, setDraft] = useState(() => draftFrom(original, account, { category: params.get('category'), variety: params.get('variety') }))
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(null)
  const set = (key) => (event) => setDraft((d) => ({ ...d, [key]: event.target.value }))
  const setPlace = (level) => (value) => setDraft((d) => changePlace(d, level, value))
  const setNumber = (key) => (event) => setDraft((d) => ({ ...d, [key]: numberText(event.target.value) }))
  const unitName = t.units[draft.unit]
  const ready =
    draft.category && draft.variety.trim() && Number(draft.quantity) > 0 && draft.neededBy >= dayText(0) && draft.state && draft.district.trim().length >= 2
  const back = original ? `/requirements/${original.id}` : '/requirements'

  async function submit(event) {
    event.preventDefault()
    if (!ready || saving) return
    setSaving(true)
    setFailed(null)
    try {
      const saved = original ? await saveRequirement(original.id, draft) : await postRequirement(draft)
      navigate(`/requirements/${saved.id}`, { replace: true })
    } catch (error) {
      setSaving(false)
      setFailed(errorKey(error, t.req.errors))
    }
  }

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8faf8]">
      <form onSubmit={submit} noValidate className="mx-auto max-w-xl animate-fade-up px-4 py-8 md:py-10">
        <BackLink to={back} label={t.req.detail.back} />
        <h1 className="mt-4 mb-6 text-3xl font-bold tracking-tight text-foreground">{original ? text.editTitle : text.newTitle}</h1>

        <div className={`space-y-5 ${panel}`}>
          <div>
            <label htmlFor="req-category" className={label}>
              {text.category}
            </label>
            <select id="req-category" value={draft.category} onChange={set('category')} required className={input}>
              <option value="">{text.chooseCategory}</option>
              {sellCategories.map(({ id }) => (
                <option key={id} value={id}>
                  {t.categories[id]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="req-variety" className={label}>
              {text.variety}
            </label>
            <input id="req-variety" value={draft.variety} onChange={set('variety')} maxLength={60} placeholder={text.varietyPlaceholder} required className={input} />
          </div>
          <div className="grid grid-cols-[1fr_8rem] gap-3">
            <div>
              <label htmlFor="req-quantity" className={label}>
                {text.quantity}
              </label>
              <input id="req-quantity" inputMode="decimal" value={draft.quantity} onChange={setNumber('quantity')} required className={input} />
            </div>
            <div>
              <label htmlFor="req-unit" className={label}>
                {text.unit}
              </label>
              <select id="req-unit" value={draft.unit} onChange={set('unit')} className={input}>
                {units.map(({ id }) => (
                  <option key={id} value={id}>
                    {t.units[id]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="req-price" className={label}>
              {text.price} <span className="font-normal text-muted">({text.pricePer(unitName)})</span>
            </label>
            <input id="req-price" inputMode="decimal" value={draft.price} onChange={setNumber('price')} aria-describedby="req-price-hint" className={input} />
            <p id="req-price-hint" className="mt-1 text-xs text-muted">
              {text.priceHint}
            </p>
          </div>
          <div>
            <label htmlFor="req-date" className={label}>
              {text.neededBy}
            </label>
            <input id="req-date" type="date" value={draft.neededBy} min={dayText(0)} max={dayText(365)} onChange={set('neededBy')} required className={input} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="req-state" className={label}>
                {text.state}
              </label>
              <select id="req-state" value={draft.state} onChange={(event) => setPlace('state')(event.target.value)} required className={input}>
                <option value="" />
                {stateOptions(t).map(({ value, label: name }) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="req-district" className={label}>
                {text.district}
              </label>
              <PlaceSelect id="req-district" level="district" place={draft} onChange={setPlace('district')} required className={input} />
            </div>
          </div>
          <div>
            <label htmlFor="req-note" className={label}>
              {text.note}
            </label>
            <textarea
              id="req-note"
              value={draft.note}
              onChange={set('note')}
              maxLength={500}
              rows={3}
              placeholder={text.notePlaceholder}
              className="w-full rounded-2xl border-2 border-card-line bg-white px-4 py-3 text-foreground outline-none transition placeholder:text-muted focus:border-primary"
            />
          </div>
        </div>

        {failed && (
          <p role="alert" className="mt-4 text-center text-sm text-red-600">
            {t.req.errors[failed]}
          </p>
        )}
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={() => navigate(back)}
            className="flex h-14 flex-1 items-center justify-center rounded-full border-2 border-primary/20 bg-white font-medium text-foreground transition hover:border-primary/50"
          >
            {text.cancel}
          </button>
          <button
            type="submit"
            disabled={!ready || saving}
            className="shine flex h-14 flex-[2] items-center justify-center gap-2 rounded-full bg-primary font-semibold text-white shadow-lg shadow-primary/20 transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-primary/50 disabled:shadow-none"
          >
            {saving ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" />}
            {saving ? text.saving : original ? text.save : text.submit}
          </button>
        </div>
      </form>
    </main>
  )
}

export default RequirementFormPage
