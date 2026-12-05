import { useState } from 'react'
import {
  Calendar,
  Camera,
  ChevronRight,
  FileText,
  Languages,
  Leaf,
  LoaderCircle,
  LogOut,
  Mail,
  MapPin,
  Package,
  Pencil,
  Phone,
  Plus,
  ShieldCheck,
  Zap,
} from 'lucide-react'
import { Link } from 'react-router'
import Avatar from '../components/Avatar.jsx'
import MyListingCard, { EmptyListings } from '../components/MyListingCard.jsx'
import { signOut, updateAccount } from '../lib/account.js'
import { usePublishedListings } from '../lib/cropListings.js'
import { useT } from '../lib/i18n.js'
import { compressImage } from '../lib/images.js'
import { stateLabel, stateOptions } from '../lib/indianStates.js'
import { setLanguage, siteLanguages, storedLanguage, useLanguage } from '../lib/language.js'
import { formatPhone } from '../lib/phone.js'

const card = 'rounded-[32px] bg-white shadow-sm ring-1 ring-card-line'
const field =
  'h-12 w-full rounded-full border-2 border-card-line bg-white px-5 text-foreground outline-none transition placeholder:text-muted focus:border-primary'
const fieldLabel = 'mb-1.5 block text-sm font-medium text-foreground'

function OptionList({ title, options }) {
  return (
    <section className={`${card} p-2`} aria-label={title}>
      <h2 className="px-4 pt-3 pb-1 text-xs font-semibold tracking-wide text-muted uppercase">{title}</h2>
      <ul>
        {options.map(({ label, href, icon: Icon, color }) => {
          const content = (
            <>
              <span className={`grid size-9 shrink-0 place-items-center rounded-full ${color}`}>
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <span className="flex-1 font-medium text-foreground">{label}</span>
              <ChevronRight className="size-4 text-muted transition group-hover:translate-x-0.5" aria-hidden="true" />
            </>
          )
          const className = 'group flex items-center gap-3 rounded-2xl px-4 py-3 transition hover:bg-primary-soft/40'
          return (
            <li key={href}>
              {href.startsWith('mailto:') ? (
                <a href={href} className={className}>
                  {content}
                </a>
              ) : (
                <Link to={href} className={className}>
                  {content}
                </Link>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function PhotoPicker({ t, account }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null) // a key of t.profile / t.sell

  async function choose(file) {
    if (!file) return
    if (!file.type.startsWith('image/')) return setError('choosePhoto')
    setBusy(true)
    setError(null)
    try {
      const photo = await compressImage(file, 320, 0.8)
      if (!updateAccount({ photo })) setError('photoNoSpace')
    } catch {
      setError('photoError')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col items-center">
      <div className="relative">
        <Avatar account={account} className="size-28 text-4xl ring-4 ring-white shadow-lg" />
        <label
          title={t.profile.changePhoto}
          className="absolute right-0 bottom-0 grid size-9 cursor-pointer place-items-center rounded-full bg-primary text-white shadow-md ring-4 ring-white transition hover:scale-110 focus-within:ring-primary/40"
        >
          {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Camera className="size-4" aria-hidden="true" />}
          <span className="sr-only">{t.profile.changePhoto}</span>
          <input
            type="file"
            accept="image/*"
            disabled={busy}
            onChange={(event) => {
              choose(event.target.files[0])
              event.target.value = ''
            }}
            className="sr-only"
          />
        </label>
      </div>
      {account.photo && (
        <button type="button" onClick={() => updateAccount({ photo: null })} className="mt-3 text-xs font-medium text-muted transition hover:text-red-600">
          {t.profile.removePhoto}
        </button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-center text-xs text-red-600">
          {t.profile[error] ?? t.sell[error]}
        </p>
      )}
    </div>
  )
}

function DetailsForm({ t, account, onDone }) {
  const [form, setForm] = useState({
    name: account.name ?? '',
    village: account.village ?? '',
    taluka: account.taluka ?? '',
    district: account.district ?? '',
    state: account.state ?? '',
    language: storedLanguage(),
  })
  const [failed, setFailed] = useState(false)
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value })
  const valid = form.name.trim() && form.state && form.district.trim()

  function save(event) {
    event.preventDefault()
    if (!valid) return
    const { language, ...details } = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()]))
    if (!updateAccount(details)) return setFailed(true)
    setLanguage(language) // the one site language, same as the header picker
    onDone()
  }

  return (
    <form onSubmit={save} className="mt-6 animate-fade-up space-y-4 text-left">
      <div>
        <label htmlFor="p-name" className={fieldLabel}>
          {t.profile.fullName}
        </label>
        <input id="p-name" required autoComplete="name" value={form.name} onChange={set('name')} className={field} />
      </div>
      <div>
        <label htmlFor="p-state" className={fieldLabel}>
          {t.profile.state}
        </label>
        <select id="p-state" required value={form.state} onChange={set('state')} className={`${field} cursor-pointer`}>
          <option value="">{t.profile.selectState}</option>
          {stateOptions(t).map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="p-district" className={fieldLabel}>
          {t.profile.district}
        </label>
        <input id="p-district" required value={form.district} onChange={set('district')} className={field} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="p-taluka" className={fieldLabel}>
            {t.profile.taluka}
          </label>
          <input id="p-taluka" value={form.taluka} onChange={set('taluka')} className={field} />
        </div>
        <div>
          <label htmlFor="p-village" className={fieldLabel}>
            {t.profile.village}
          </label>
          <input id="p-village" value={form.village} onChange={set('village')} className={field} />
        </div>
      </div>
      <div>
        <label htmlFor="p-language" className={fieldLabel}>
          {t.profile.language}
        </label>
        <select id="p-language" value={form.language} onChange={set('language')} className={`${field} cursor-pointer`}>
          {siteLanguages.map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {failed && (
        <p role="alert" className="text-sm text-red-600">
          {t.profile.saveError}
        </p>
      )}
      <div className="flex gap-3 pt-1">
        <button
          type="button"
          onClick={onDone}
          className="h-11 flex-1 rounded-full border-2 border-primary/20 font-medium text-foreground transition hover:border-primary/50"
        >
          {t.common.cancel}
        </button>
        <button
          type="submit"
          disabled={!valid}
          className="shine h-11 flex-1 rounded-full bg-primary font-medium text-white shadow-md shadow-primary/20 transition hover:bg-primary/90 disabled:bg-primary/50 disabled:shadow-none"
        >
          {t.common.save}
        </button>
      </div>
    </form>
  )
}

function ProfilePage({ account }) {
  const t = useT()
  const [editing, setEditing] = useState(false)
  const isFarmer = account.role === 'farmer'
  const mine = usePublishedListings().filter((listing) => listing.ownerPhone === account.phone)
  const place = [account.village, account.taluka, account.district, stateLabel(t, account.state)].filter(Boolean).join(', ')
  const currentLanguage = useLanguage()
  const language = siteLanguages.find(({ id }) => id === currentLanguage)?.label
  const memberSince = account.createdAt && new Date(account.createdAt).toLocaleDateString(t.locale, { month: 'long', year: 'numeric' })

  const details = [
    { icon: Phone, label: t.profile.mobile, value: `+91 ${formatPhone(account.phone)}` },
    { icon: MapPin, label: t.profile.location, value: place },
    { icon: Languages, label: t.profile.language, value: language },
    { icon: Calendar, label: t.profile.memberSince, value: memberSince },
  ].filter(({ value }) => value)

  const accountOptions = [
    ...(isFarmer
      ? [
          { label: t.common.sellYourCrop, href: '/sell', icon: Plus, color: 'bg-primary-soft text-primary' },
          { label: t.common.myListings, href: '/my-listings', icon: Package, color: 'bg-blue-50 text-blue-600' },
          { label: t.common.boostPlans, href: '/boost', icon: Zap, color: 'bg-amber-50 text-amber-600' },
        ]
      : []),
    { label: t.common.carbonCredits, href: '/carbon-credits', icon: Leaf, color: 'bg-carbon/10 text-carbon' },
  ]
  const policyOptions = [
    { label: t.profile.privacyPolicy, href: '/privacy', icon: ShieldCheck, color: 'bg-primary-soft text-primary' },
    { label: t.profile.terms, href: '/terms', icon: FileText, color: 'bg-slate-100 text-slate-600' },
    { label: t.profile.contactSupport, href: 'mailto:support@krushisetu.com', icon: Mail, color: 'bg-rose-50 text-rose-600' },
  ]

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8faf8]">
      <div className={`mx-auto grid gap-6 px-4 py-8 md:py-10 ${isFarmer ? 'max-w-6xl lg:grid-cols-[360px_1fr] lg:items-start' : 'max-w-md'}`}>
        <div className={`space-y-6 ${isFarmer ? 'lg:sticky lg:top-24' : ''}`}>
          <section className={`${card} animate-fade-up p-6 text-center`}>
            <PhotoPicker t={t} account={account} />
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-foreground">{account.name}</h1>
            <span className="mt-2 inline-block rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">{t.roles[account.role]}</span>

            {editing ? (
              <DetailsForm t={t} account={account} onDone={() => setEditing(false)} />
            ) : (
              <>
                <dl className="mt-6 space-y-3 text-left text-sm">
                  {details.map(({ icon: Icon, label, value }) => (
                    <div key={label} className="flex items-start gap-3">
                      <Icon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
                      <div className="min-w-0">
                        <dt className="text-xs text-muted">{label}</dt>
                        <dd className="break-words text-foreground">{value}</dd>
                      </div>
                    </div>
                  ))}
                </dl>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-full border-2 border-primary/20 font-medium text-foreground transition hover:border-primary/50 hover:bg-primary-soft/40"
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  {t.profile.editDetails}
                </button>
              </>
            )}
          </section>

          <div className="animate-fade-up space-y-6 [animation-delay:100ms]">
            <OptionList title={t.profile.account} options={accountOptions} />
            <OptionList title={t.profile.privacyPolicies} options={policyOptions} />
            <button
              type="button"
              onClick={signOut}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-full border-2 border-red-100 bg-white font-medium text-red-600 transition hover:border-red-200 hover:bg-red-50"
            >
              <LogOut className="size-4" aria-hidden="true" />
              {t.header.logOut}
            </button>
          </div>
        </div>

        {isFarmer && (
          <div className="min-w-0 animate-fade-up space-y-8 [animation-delay:150ms]">
            <div className="grid grid-cols-2 gap-4">
              <div className={`${card} p-5`}>
                <p className="text-3xl font-bold text-primary">{mine.length}</p>
                <p className="mt-1 text-sm text-muted">{t.profile.activeListings(mine.length)}</p>
              </div>
              <div className={`${card} p-5`}>
                <p className="text-3xl font-bold text-foreground">{mine.reduce((sum, listing) => sum + (listing.views ?? 0), 0)}</p>
                <p className="mt-1 text-sm text-muted">{t.profile.listingViews}</p>
              </div>
            </div>

            <section className="relative overflow-hidden rounded-[32px] bg-linear-to-r from-amber-500 to-orange-500 p-7 text-white shadow-lg shadow-orange-500/20">
              <Zap className="pointer-events-none absolute -right-4 -bottom-12 size-48 rotate-12 text-white/10" aria-hidden="true" />
              <h2 className="text-2xl font-bold tracking-tight">{t.dashboard.boostTitle}</h2>
              <p className="mt-2 max-w-72 text-white/90">{t.dashboard.boostText}</p>
              <Link
                to="/boost"
                className="shine group mt-5 inline-flex h-11 items-center gap-1.5 rounded-full bg-white px-5 font-medium text-orange-600 transition hover:shadow-lg"
              >
                {t.dashboard.viewPlans}
                <ChevronRight className="size-4 transition group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
            </section>

            <section aria-labelledby="profile-listings">
              <div className="mb-5 flex items-center justify-between gap-4">
                <h2 id="profile-listings" className="text-2xl font-bold tracking-tight text-primary">
                  {t.common.myListings}
                </h2>
                {mine.length > 0 && (
                  <Link to="/my-listings" className="group flex items-center gap-1 font-medium text-primary">
                    {t.common.viewAll}
                    <ChevronRight className="size-4 transition group-hover:translate-x-0.5" aria-hidden="true" />
                  </Link>
                )}
              </div>
              {mine.length > 0 ? (
                <div className="grid gap-6 sm:grid-cols-2">
                  {mine.slice(0, 4).map((listing) => (
                    <MyListingCard key={listing.id} listing={listing} />
                  ))}
                </div>
              ) : (
                <EmptyListings />
              )}
            </section>
          </div>
        )}
      </div>
    </main>
  )
}

export default ProfilePage
