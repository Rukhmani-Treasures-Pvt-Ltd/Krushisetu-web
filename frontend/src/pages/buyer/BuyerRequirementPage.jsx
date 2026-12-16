import { useState } from 'react'
import { BadgeCheck, LoaderCircle, Lock, MessageCircle, Pencil, Phone, ShieldAlert } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router'
import { BackLink, LoadState, PersonLine, RequirementSummary } from '../../components/RequirementParts.jsx'
import { contactCredits, contactForOffer, useContacts } from '../../lib/buyer.js'
import { useT } from '../../lib/i18n.js'
import { useListingLink } from '../../lib/listingLink.js'
import { formatPhone } from '../../lib/phone.js'
import { amount, errorKey, panel, requirementTitle, rupees, setRequirementStatus, unlockOffer, useApiData } from '../../lib/requirements.js'
import { timeAgo } from '../../lib/time.js'

const button = 'flex h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition hover:-translate-y-0.5'

// /requirements/:id for the buyer who posted it: the details, close / reopen, and farmers' offers.
function BuyerRequirementPage({ account }) {
  const { id } = useParams()
  const t = useT()
  const { status, data, error, reload, replace } = useApiData(`/requirements/${id}/`)

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8faf8]">
      <div className="mx-auto max-w-3xl px-4 py-8 md:py-10">
        <BackLink to="/requirements" label={t.req.detail.back} />
        <div className="mt-4">
          {status !== 'ready' ? (
            <LoadState t={t} status={status} onRetry={reload} notFound={error?.status === 404} />
          ) : (
            <Details t={t} account={account} requirement={data} onChange={replace} />
          )}
        </div>
      </div>
    </main>
  )
}

function Details({ t, account, requirement, onChange }) {
  const text = t.req.detail
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(null)
  const title = requirementTitle(t, requirement)
  const offers = requirement.offers ?? []

  async function change(status) {
    setBusy(true)
    setFailed(null)
    try {
      onChange(await setRequirementStatus(requirement.id, status))
    } catch (error) {
      setFailed(errorKey(error, t.req.errors))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <RequirementSummary t={t} requirement={requirement}>
        {requirement.status === 'hidden' && (
          <p className="mt-4 flex gap-2 rounded-2xl bg-red-50 p-3 text-sm text-red-700">
            <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
            {text.hiddenNote(requirement.hideReason)}
          </p>
        )}
        {requirement.status === 'closed' && <p className="mt-4 rounded-2xl bg-slate-50 p-3 text-sm text-slate-600">{text.closedNote}</p>}
        {requirement.status === 'expired' && <p className="mt-4 rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">{t.req.errors.date_passed}</p>}
        {requirement.status !== 'hidden' && (
          <div className="mt-5 flex flex-wrap gap-2 border-t border-card-line pt-4">
            {requirement.status !== 'closed' && (
              <Link to={`/requirements/${requirement.id}/edit`} className={`${button} border-2 border-primary/20 bg-white text-foreground hover:border-primary/50`}>
                <Pencil className="size-4" aria-hidden="true" />
                {text.edit}
              </Link>
            )}
            {requirement.status === 'open' ? (
              <button type="button" disabled={busy} onClick={() => change('closed')} className={`${button} bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-60`}>
                {text.close}
              </button>
            ) : (
              requirement.status === 'closed' && (
                <button type="button" disabled={busy} onClick={() => change('open')} className={`${button} bg-primary text-white hover:bg-primary/90 disabled:opacity-60`}>
                  {text.reopen}
                </button>
              )
            )}
          </div>
        )}
        {failed && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {t.req.errors[failed]}
          </p>
        )}
      </RequirementSummary>

      <section aria-labelledby="offers-title">
        <h2 id="offers-title" className="mb-3 text-xl font-semibold tracking-tight text-foreground">
          {text.offersTitle} <span className="text-base font-normal text-muted">({offers.length})</span>
        </h2>
        {offers.length === 0 ? (
          <p className={`text-center text-sm text-muted ${panel}`}>{text.noOffers}</p>
        ) : (
          <ul className="stagger space-y-4">
            {offers.map((offer) => (
              <OfferCard key={offer.id} t={t} account={account} requirement={requirement} title={title} offer={offer} />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function OfferCard({ t, account, requirement, title, offer }) {
  const text = t.req.detail
  const dialog = t.buyer.dialog
  const open = useListingLink()
  const { pathname } = useLocation()
  const { contacts } = useContacts(account)
  const contact = contactForOffer(contacts, requirement.id, offer)
  const credits = contactCredits(account)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null) // 'no_credits' or a key of t.req.errors

  async function getNumber() {
    if (credits < 1) return setProblem('no_credits')
    setBusy(true)
    setProblem(null)
    try {
      await unlockOffer(requirement.id, offer.id)
    } catch (error) {
      setProblem(error.code === 'no_credits' ? 'no_credits' : errorKey(error, t.req.errors))
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className={`animate-fade-up ${panel}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PersonLine t={t} person={offer.farmer}>
          <span className="block text-xs text-muted">{timeAgo(offer.updatedAt, t.locale)}</span>
        </PersonLine>
        <div className="text-right">
          <p className="text-xl font-bold text-primary-dark">
            {rupees(offer.price)}
            <span className="text-sm font-normal text-muted">/{t.units[requirement.unit]}</span>
          </p>
          <p className="text-xs text-muted">{text.canSupply(amount(t, offer.quantity, requirement.unit))}</p>
        </div>
      </div>
      {offer.message && <p className="mt-3 rounded-2xl bg-[#f6f8f6] p-3 text-sm whitespace-pre-line text-foreground">{offer.message}</p>}
      {offer.listing && (
        <Link {...open(offer.listing.id)} className="mt-3 flex items-center gap-3 rounded-2xl border border-card-line p-2 pr-4 text-sm transition hover:border-primary/40">
          {offer.listing.photo && <img src={offer.listing.photo} alt="" className="size-12 rounded-xl object-cover" />}
          <span className="min-w-0">
            <span className="block truncate font-medium text-foreground">{offer.listing.title}</span>
            <span className="text-xs font-medium text-primary">{text.seeListing}</span>
          </span>
        </Link>
      )}

      <div className="mt-4 border-t border-card-line pt-4">
        {contact ? (
          <div>
            <p className="text-xs text-muted">{dialog.number}</p>
            <p className="text-2xl font-bold tracking-wide text-foreground">+91 {formatPhone(contact.phone)}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <a href={`tel:${contact.phone}`} className={`${button} bg-primary text-white`}>
                <Phone className="size-4" aria-hidden="true" />
                {dialog.call}
              </a>
              <a
                href={`https://wa.me/${contact.phone.replace(/\D/g, '')}?text=${encodeURIComponent(text.whatsappText(title))}`}
                target="_blank"
                rel="noreferrer"
                className={`${button} bg-whatsapp text-white`}
              >
                <MessageCircle className="size-4" aria-hidden="true" />
                {dialog.whatsapp}
              </a>
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-xs text-primary">
              <BadgeCheck className="size-3.5" aria-hidden="true" />
              {dialog.savedUntil(new Date(contact.expiresAt).toLocaleDateString(t.locale, { day: 'numeric', month: 'short' }))}
            </p>
          </div>
        ) : (
          <div>
            <button type="button" onClick={getNumber} disabled={busy} className={`${button} shine w-full bg-primary text-white shadow-md shadow-primary/20 disabled:opacity-60`}>
              {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Lock className="size-4" aria-hidden="true" />}
              {dialog.getNumber}
            </button>
            {credits > 0 && <p className="mt-2 text-center text-xs text-muted">{dialog.usesOne(credits)}</p>}
            {problem === 'no_credits' ? (
              <div role="status" className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <p>{dialog.noCredits}</p>
                <Link to={`/plans?back=${encodeURIComponent(pathname)}`} className="mt-1 inline-block font-semibold underline">
                  {dialog.seePlans}
                </Link>
              </div>
            ) : (
              problem && (
                <p role="alert" className="mt-2 text-center text-sm text-red-600">
                  {t.req.errors[problem]}
                </p>
              )
            )}
          </div>
        )}
      </div>
    </li>
  )
}

export default BuyerRequirementPage
