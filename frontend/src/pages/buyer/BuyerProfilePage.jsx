import { useState } from 'react'
import { Bell, ChevronDown, ChevronRight, CircleHelp, CreditCard, FileText, Globe, Heart, LogOut, MapPin, Pencil, Phone, ReceiptIndianRupee, Settings, ShieldCheck, Sparkles, Trash2 } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import CropCard from '../../components/CropCard.jsx'
import { DetailsForm, GoogleCard, PhotoPicker } from '../../components/ProfileParts.jsx'
import { signOut } from '../../lib/account.js'
import { contactCredits, useSaved } from '../../lib/buyer.js'
import { useInterests } from '../../lib/interests.js'
import { useT } from '../../lib/i18n.js'
import { stateLabel } from '../../lib/indianStates.js'
import { setLanguage, siteLanguages, useLanguage } from '../../lib/language.js'
import { notifications } from '../../lib/notifications.js'

const rowClass = 'group flex w-full items-center gap-4 rounded-[28px] bg-white p-4 text-left shadow-sm ring-1 ring-card-line transition sm:p-5'
const linkRow = `${rowClass} hover:-translate-y-0.5 hover:shadow-md`

function RowContent({ icon: Icon, color, title, text, danger, chevron = true, right }) {
  return (
    <>
      <span className={`grid size-12 shrink-0 place-items-center rounded-full ${color}`}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block font-medium ${danger ? 'text-red-600' : 'text-foreground'}`}>{title}</span>
        <span className="block text-sm text-muted">{text}</span>
      </span>
      {right}
      {chevron && <ChevronRight className="size-5 shrink-0 text-muted transition group-hover:translate-x-0.5" aria-hidden="true" />}
    </>
  )
}

function LanguageRow({ t }) {
  const language = useLanguage()
  return (
    <div className={rowClass}>
      <RowContent
        icon={Globe}
        color="bg-primary-soft text-primary"
        title={t.profile.language}
        text={t.buyer.profile.languageText}
        chevron={false}
        right={
          <span className="relative flex h-11 shrink-0 items-center gap-2 rounded-full border border-card-line pr-9 pl-3 text-sm focus-within:ring-2 focus-within:ring-primary/30">
            <Globe className="size-4 text-muted" aria-hidden="true" />
            <select
              aria-label={t.profile.language}
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              className="cursor-pointer appearance-none bg-transparent font-medium text-foreground outline-none"
            >
              {siteLanguages.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 size-4 text-muted" aria-hidden="true" />
          </span>
        }
      />
    </div>
  )
}

// Algorithm 5: what the app has learned about the buyer's crops, with an on/off switch and a clear button.
function InterestsCard({ t, account }) {
  const text = t.interests
  const { status, data, setPersonalise, clear, retry } = useInterests(account)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function run(action, done = '') {
    setBusy(true)
    setMessage('')
    try {
      await action()
      setMessage(done)
    } catch {
      setMessage(text.saveError)
    } finally {
      setBusy(false)
    }
  }

  const cropName = (key) => text.crops[key] ?? key.charAt(0).toUpperCase() + key.slice(1)
  const groupName = (key) => t.exploreCategories[key] ?? t.categories[key] ?? key
  const on = data?.personalise
  const chips = (title, list, name) =>
    list.length > 0 && (
      <div>
        <p className="text-xs font-medium text-muted">{title}</p>
        <ul className="mt-1.5 flex flex-wrap gap-2">
          {list.map(({ key }) => (
            <li key={key} className="rounded-full bg-primary-soft px-3 py-1 text-sm font-medium text-primary">
              {name(key)}
            </li>
          ))}
        </ul>
      </div>
    )

  return (
    <section aria-labelledby="interests-title" className="w-full rounded-[28px] bg-white p-4 shadow-sm ring-1 ring-card-line sm:p-5">
      <div className="flex items-start gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-amber-50 text-amber-600">
          <Sparkles className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="interests-title" className="font-medium text-foreground">
            {text.title}
          </h2>
          <p className="text-sm text-muted">{text.text}</p>
        </div>
      </div>

      {status === 'loading' ? (
        <p role="status" className="mt-4 text-sm text-muted">
          {text.loading}
        </p>
      ) : status === 'error' ? (
        <p role="alert" className="mt-4 flex items-center gap-3 text-sm text-muted">
          {text.error}
          <button type="button" onClick={retry} className="font-semibold text-primary underline underline-offset-2">
            {t.listing.retry}
          </button>
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          <label className="flex cursor-pointer items-center justify-between gap-4">
            <span className="text-sm font-medium text-foreground">{text.switchLabel}</span>
            <input
              type="checkbox"
              role="switch"
              checked={on}
              disabled={busy}
              onChange={(event) => run(() => setPersonalise(event.target.checked))}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className="relative h-7 w-12 shrink-0 rounded-full bg-slate-300 transition peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40 peer-disabled:opacity-60 after:absolute after:top-1 after:left-1 after:size-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5"
            />
          </label>
          {!on ? (
            <p className="text-sm text-muted">{text.offText}</p>
          ) : data.items.length === 0 && data.categories.length === 0 ? (
            <p className="text-sm text-muted">{text.nothingYet}</p>
          ) : (
            <>
              {chips(text.yourCrops, data.items, cropName)}
              {chips(text.yourCategories, data.categories, groupName)}
              <button
                type="button"
                disabled={busy}
                onClick={() => run(clear, text.cleared)}
                className="flex items-center gap-1.5 text-sm font-medium text-red-600 transition hover:text-red-700 disabled:opacity-60"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                {text.clear}
              </button>
            </>
          )}
          {message && (
            <p role="status" className="text-sm text-muted">
              {message}
            </p>
          )}
        </div>
      )}
    </section>
  )
}

function SettingsTab({ t, account }) {
  const [editing, setEditing] = useState(false)
  const text = t.buyer.profile
  const unread = notifications.useUnreadCount()

  return (
    <div className="stagger space-y-4">
      <LanguageRow t={t} />

      <div className={editing ? `${rowClass} block` : ''}>
        {editing ? (
          <DetailsForm t={t} account={account} onDone={() => setEditing(false)} />
        ) : (
          <button type="button" onClick={() => setEditing(true)} className={linkRow}>
            <RowContent icon={Pencil} color="bg-slate-100 text-slate-600" title={t.profile.editDetails} text={text.editText} />
          </button>
        )}
      </div>

      <InterestsCard t={t} account={account} />

      <Link to="/contacts" className={linkRow}>
        <RowContent icon={Phone} color="bg-primary-soft text-primary" title={t.buyer.myContacts} text={text.contactsText(contactCredits(account))} />
      </Link>
      <Link to="/plans" className={linkRow}>
        <RowContent icon={CreditCard} color="bg-amber-50 text-amber-600" title={t.buyer.plansPage.title} text={text.plansText} />
      </Link>
      <Link to="/payments" className={linkRow}>
        <RowContent icon={ReceiptIndianRupee} color="bg-sky-50 text-sky-700" title={t.pay.title} text={t.pay.subtitle} />
      </Link>
      <Link to="/notifications" className={linkRow}>
        <RowContent
          icon={Bell}
          color="bg-amber-50 text-amber-600"
          title={text.notifications}
          text={t.notes.profileText}
          right={unread > 0 && <span className="shrink-0 rounded-full bg-red-500 px-2.5 py-0.5 text-xs font-bold text-white">{t.notes.unreadCount(unread)}</span>}
        />
      </Link>
      <GoogleCard t={t} account={account} />
      <Link to="/privacy" className={linkRow}>
        <RowContent icon={ShieldCheck} color="bg-primary-soft text-primary" title={text.privacy} text={text.privacyText} />
      </Link>
      <Link to="/terms" className={linkRow}>
        <RowContent icon={FileText} color="bg-slate-100 text-slate-600" title={t.profile.terms} text={text.termsText} />
      </Link>
      <Link to="/help" className={linkRow}>
        <RowContent icon={CircleHelp} color="bg-blue-50 text-blue-600" title={text.help} text={text.helpText} />
      </Link>
      <button type="button" onClick={signOut} className={`${linkRow} hover:bg-red-50/50`}>
        <RowContent icon={LogOut} color="bg-red-50 text-red-500" title={t.header.logOut} text={text.logoutText} danger chevron={false} />
      </button>
    </div>
  )
}

function SavedTab({ t, account }) {
  const { cards: saved, status } = useSaved(account)
  const text = t.buyer.profile

  if (saved.length === 0 && status !== 'ready') return <p className="py-14 text-center text-muted">{t.explore.loading}</p>
  if (saved.length === 0)
    return (
      <div className="animate-fade-up rounded-[32px] bg-white px-6 py-14 text-center shadow-sm ring-1 ring-card-line">
        <Heart className="mx-auto size-12 text-muted" strokeWidth={1.5} aria-hidden="true" />
        <p className="mt-4 text-xl font-medium text-foreground">{text.noFavorites}</p>
        <p className="mt-1 text-sm text-muted">{text.noFavoritesText}</p>
        <Link
          to="/explore"
          className="shine mt-8 inline-flex h-12 items-center rounded-full bg-primary px-7 font-medium text-white shadow-lg shadow-primary/20 transition hover:bg-primary/90"
        >
          {text.exploreCrops}
        </Link>
      </div>
    )

  return (
    <div className="stagger grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {saved.map((listing) => (
        <CropCard key={listing.id} listing={listing} />
      ))}
    </div>
  )
}

function BuyerProfilePage({ account }) {
  const t = useT()
  const text = t.buyer.profile
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'settings' ? 'settings' : 'saved'
  const place = [account.district, stateLabel(t, account.state)].filter(Boolean).join(', ')
  const tabs = [
    { id: 'saved', label: text.saved, icon: Heart },
    { id: 'settings', label: text.settings, icon: Settings },
  ]

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#fafbfa]">
      <div className="mx-auto max-w-4xl px-4 py-8">
        <section className="flex animate-fade-up flex-col items-center gap-5 rounded-[32px] bg-white p-6 text-center shadow-sm ring-1 ring-card-line sm:flex-row sm:items-start sm:text-left">
          <PhotoPicker t={t} account={account} />
          <div className="min-w-0 sm:pt-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">{account.name}</h1>
            {place && (
              <p className="mt-1 flex items-center justify-center gap-1.5 text-muted sm:justify-start">
                <MapPin className="size-4 shrink-0" aria-hidden="true" />
                {place}
              </p>
            )}
            <div className="mt-3 flex flex-wrap justify-center gap-2 text-sm font-medium sm:justify-start">
              <span className="flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary-soft px-3 py-1 text-primary">
                <Phone className="size-3.5" aria-hidden="true" />
                {text.verified}
              </span>
              <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-amber-900">{t.roles.buyer}</span>
            </div>
          </div>
        </section>

        <div role="tablist" aria-label={t.header.myProfile} className="mt-6 grid max-w-xl grid-cols-2 gap-1 rounded-[28px] bg-[#f1f3f1] p-1.5">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              onClick={() => setParams(id === 'saved' ? {} : { tab: id }, { replace: true, preventScrollReset: true })}
              className={`flex h-11 items-center justify-center gap-2 rounded-3xl text-sm font-medium transition ${tab === id ? 'bg-white text-foreground shadow-sm' : 'text-muted hover:text-foreground'}`}
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="mt-6">
          {tab === 'saved' ? <SavedTab t={t} account={account} /> : <SettingsTab t={t} account={account} />}
        </div>
      </div>
    </main>
  )
}

export default BuyerProfilePage
