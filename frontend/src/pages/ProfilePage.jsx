import { useState } from 'react'
import { Calendar, ChevronRight, FileText, Languages, LifeBuoy, LogOut, MapPin, Package, Pencil, Phone, Plus, ReceiptIndianRupee, ShieldCheck, Zap } from 'lucide-react'
import { Link } from 'react-router'
import MyListingCard, { EmptyListings } from '../components/MyListingCard.jsx'
import { card, DetailsForm, GoogleCard, OptionList, PhotoPicker } from '../components/ProfileParts.jsx'
import { signOut } from '../lib/account.js'
import { useMyListings } from '../lib/cropListings.js'
import { useT } from '../lib/i18n.js'
import { stateLabel } from '../lib/indianStates.js'
import { siteLanguages, useLanguage } from '../lib/language.js'
import { formatPhone } from '../lib/phone.js'
import BuyerProfilePage from './buyer/BuyerProfilePage.jsx'

// Buyers get their own profile (Saved / Settings); this page is the farmer's.
function ProfilePage({ account }) {
  if (account.role === 'buyer') return <BuyerProfilePage account={account} />
  return <FarmerProfile account={account} />
}

function FarmerProfile({ account }) {
  const t = useT()
  const [editing, setEditing] = useState(false)
  const isFarmer = account.role === 'farmer'
  const { listings: mine } = useMyListings(isFarmer ? account : null)
  const active = mine.filter((listing) => listing.status === 'active')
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
          { label: t.pay.title, href: '/payments', icon: ReceiptIndianRupee, color: 'bg-sky-50 text-sky-700' },
        ]
      : []),
  ]
  const policyOptions = [
    { label: t.profile.privacyPolicy, href: '/privacy', icon: ShieldCheck, color: 'bg-primary-soft text-primary' },
    { label: t.profile.terms, href: '/terms', icon: FileText, color: 'bg-slate-100 text-slate-600' },
    { label: t.support.title, href: '/help', icon: LifeBuoy, color: 'bg-rose-50 text-rose-600' },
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
            {accountOptions.length > 0 && <OptionList title={t.profile.account} options={accountOptions} />}
            <GoogleCard t={t} account={account} />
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
                <p className="text-3xl font-bold text-primary">{active.length}</p>
                <p className="mt-1 text-sm text-muted">{t.profile.activeListings(active.length)}</p>
              </div>
              <div className={`${card} p-5`}>
                <p className="text-3xl font-bold text-foreground">{mine.reduce((sum, listing) => sum + listing.views, 0)}</p>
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
