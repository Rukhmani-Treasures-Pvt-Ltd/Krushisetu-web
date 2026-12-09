import { useState } from 'react'
import { ArrowLeft, Check, CircleCheck, Phone } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { buyPack, contactCredits, pricePerContact, usePacks } from '../../lib/buyer.js'
import { useT } from '../../lib/i18n.js'

const card = 'rounded-2xl border border-card-line bg-white p-5 shadow-sm'

// Only same-site paths may be used as the "back to listing" target.
const safeBack = (value) => (value?.startsWith('/') && !value.startsWith('//') ? value : null)

function PlansPage({ account }) {
  const t = useT()
  const text = t.buyer.plansPage
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const back = safeBack(params.get('back'))
  const [packId, setPackId] = useState(null)
  const [done, setDone] = useState(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const { items: packs, status, testMode } = usePacks()
  const chosen = packs.find(({ id }) => id === packId)
  const credits = contactCredits(account)

  async function handleBuy() {
    if (busy) return
    setBusy(true)
    setFailed(false)
    try {
      const { added, credits: total } = await buyPack(chosen.id)
      setDone({ added, total })
      setPackId(null)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8f8f6] pb-36">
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
          <p className="text-lg font-medium text-foreground">{text.title}</p>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-4 pt-6">
        <div className="animate-fade-up text-center">
          <span className="mx-auto grid size-16 place-items-center rounded-full bg-primary-soft text-primary-dark">
            <Phone className="size-8" aria-hidden="true" />
          </span>
          <h1 className="mt-5 text-3xl font-bold tracking-tight text-foreground">{text.heading}</h1>
          <p className="mt-2 text-muted">{text.subtitle}</p>
          {credits > 0 && !done && <p className="mt-3 inline-block rounded-full bg-primary-soft px-4 py-1.5 text-sm font-medium text-primary">{text.balance(credits)}</p>}
        </div>

        <div className="stagger mt-8 space-y-6">
          {done ? (
            <section className={`${card} py-10 text-center`} role="status">
              <span className="mx-auto grid size-16 animate-pop place-items-center rounded-full bg-primary-soft text-primary">
                <CircleCheck className="size-8" aria-hidden="true" />
              </span>
              <h2 className="mt-4 text-xl font-bold text-foreground">{text.successTitle}</h2>
              <p className="mt-2 text-muted">{text.successText(done.added, done.total)}</p>
              <Link
                to={back ?? '/explore'}
                className="shine mt-6 inline-flex h-11 items-center rounded-full bg-primary px-6 font-semibold text-white shadow-md shadow-primary/20 transition hover:bg-primary/90"
              >
                {back ? text.backToListing : text.exploreCrops}
              </Link>
            </section>
          ) : (
            <section className={card}>
              <h2 className="font-semibold text-foreground">{text.whatYouGet}</h2>
              <ul className="mt-3 space-y-2.5">
                {text.perks.map((perk) => (
                  <li key={perk} className="flex items-center gap-3 text-sm text-foreground">
                    <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                    {perk}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <fieldset>
            <legend className="mb-4 font-semibold text-foreground">{text.choosePack}</legend>
            <div className="space-y-4">
              {status !== 'ready' && <p className="text-sm text-muted">{status === 'error' ? text.loadError : t.explore.loading}</p>}
              {packs.map((pack) => {
                const selected = packId === pack.id
                return (
                  <label
                    key={pack.id}
                    className={`relative flex cursor-pointer items-center gap-4 rounded-2xl border bg-white p-5 shadow-sm transition duration-300 has-focus-visible:ring-2 has-focus-visible:ring-primary ${
                      selected ? 'border-primary ring-2 ring-primary/20' : 'border-card-line hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md'
                    }`}
                  >
                    {pack.popular && (
                      <span className="absolute -top-px right-0 rounded-tr-2xl rounded-bl-2xl bg-primary-dark px-3 py-0.5 text-xs font-medium text-white">
                        {text.mostPopular}
                      </span>
                    )}
                    <input type="radio" name="pack" value={pack.id} checked={selected} onChange={() => setPackId(pack.id)} className="sr-only" />
                    <span
                      className={`grid size-12 shrink-0 place-items-center rounded-full transition ${selected ? 'animate-pop bg-primary text-white' : 'bg-primary-soft text-primary-dark'}`}
                    >
                      {selected ? <Check className="size-5" aria-hidden="true" /> : <Phone className="size-5" aria-hidden="true" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-foreground">{text.packs[pack.id]}</span>
                      <span className="block text-sm text-muted">{text.contacts(pack.contacts)}</span>
                    </span>
                    <span className={`shrink-0 text-right ${pack.popular ? 'pt-3' : ''}`}>
                      <span className="block text-2xl font-bold text-primary-dark">₹{pack.price.toLocaleString('en-IN')}</span>
                      <span className="block text-xs text-muted">{text.perContact(pricePerContact(pack))}</span>
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>
        </div>
      </div>

      {chosen && (
        <div className="fixed inset-x-0 bottom-0 z-30 animate-[fade-up_0.25s_ease-out] border-t border-card-line bg-white/95 shadow-[0_-8px_30px_rgb(0_0_0/0.06)] backdrop-blur">
          <div className="mx-auto max-w-2xl px-4 py-3">
            <div className="flex items-center gap-4">
              <p className="min-w-0 flex-1 truncate font-semibold text-foreground">{text.summary(text.packs[chosen.id], chosen.contacts)}</p>
              <button
                type="button"
                onClick={handleBuy}
                disabled={busy || !testMode}
                className="shine flex h-12 disabled:opacity-60 shrink-0 items-center gap-2 rounded-full bg-primary px-6 font-semibold text-white shadow-lg shadow-primary/25 transition hover:-translate-y-0.5 hover:bg-primary/90"
              >
                {text.buyFor(chosen.price.toLocaleString('en-IN'))}
              </button>
            </div>
            <p className="mt-2 text-xs text-muted">{testMode ? text.testMode : text.paymentsSoon}</p>
            {failed && (
              <p role="alert" className="mt-1 text-sm text-red-600">
                {text.saveError}
              </p>
            )}
          </div>
        </div>
      )}
    </main>
  )
}

export default PlansPage
