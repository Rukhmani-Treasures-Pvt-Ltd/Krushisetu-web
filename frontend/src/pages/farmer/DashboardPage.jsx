import { ChevronRight, ClipboardList, Package, Plus, Zap } from 'lucide-react'
import { Link } from 'react-router'
import MyListingCard, { EmptyListings, ListingsStatus } from '../../components/MyListingCard.jsx'
import { listingTitle } from '../../data/sellOptions.js'
import { boostClock, endsSoon } from '../../lib/boost.js'
import { useMyListings } from '../../lib/cropListings.js'
import { useT } from '../../lib/i18n.js'

const actions = [
  { key: 'sellYourCrop', href: '/sell', icon: Plus, color: 'bg-primary shadow-primary/30' },
  { key: 'myListings', href: '/my-listings', icon: Package, color: 'bg-blue-500 shadow-blue-500/30' },
  { key: 'boostPlans', href: '/boost', icon: Zap, color: 'bg-amber-500 shadow-amber-500/30' },
  { key: 'buyerRequirements', href: '/requirements', icon: ClipboardList, color: 'bg-violet-500 shadow-violet-500/30' },
]

// Home page for a signed-in farmer.
function DashboardPage({ account }) {
  const t = useT()
  const { listings: mine, status, reload } = useMyListings(account)
  // Boosts ending within 2 hours: remind the farmer to extend them.
  const ending = mine.filter((listing) => listing.status === 'active' && endsSoon(listing))

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8faf8]">
      <div className="mx-auto max-w-6xl px-4 py-8 md:py-10">
        <h1 className="animate-fade-up text-3xl font-bold tracking-tight text-foreground md:text-4xl">{t.dashboard.welcome(account.name.split(' ')[0])}</h1>
        <p className="mt-1 animate-fade-up text-muted [animation-delay:60ms]">{t.dashboard.manage}</p>

        <div className="mt-8 grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-4">
          {actions.map(({ key, href, icon: Icon, color }, i) => (
            <Link
              key={key}
              to={href}
              style={{ animationDelay: `${100 + i * 60}ms` }}
              className="group flex animate-fade-up flex-col items-center gap-2 rounded-[24px] bg-white px-2 py-4 text-center sm:gap-3 sm:rounded-[32px] sm:p-5 shadow-sm ring-1 ring-card-line transition duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-black/5 md:p-6"
            >
              <span className={`grid size-12 place-items-center sm:size-14 rounded-full text-white shadow-lg transition duration-300 group-hover:scale-110 group-hover:rotate-6 ${color}`}>
                <Icon className="size-6" aria-hidden="true" />
              </span>
              <span className="text-sm leading-tight font-medium text-foreground sm:text-base">{t.common[key]}</span>
            </Link>
          ))}
        </div>

        {ending.map((listing) => (
          <Link
            key={listing.id}
            to={`/boost?for=${listing.id}`}
            className="mt-6 flex animate-fade-up items-center gap-3 rounded-2xl bg-amber-50 p-4 text-amber-900 ring-1 ring-amber-200 transition hover:bg-amber-100"
          >
            <Zap className="size-5 shrink-0 text-amber-600" aria-hidden="true" />
            <span className="min-w-0 flex-1 text-sm">
              {t.boost.endsSoonBanner(listingTitle(listing, t.categories[listing.category]), boostClock(listing.boost.until, t.locale))}
            </span>
            <span className="shrink-0 text-sm font-semibold text-amber-700">{t.boost.extend}</span>
          </Link>
        ))}

        <section className="relative mt-8 animate-fade-up overflow-hidden rounded-[32px] bg-linear-to-r from-amber-500 to-orange-500 p-7 text-white shadow-lg shadow-orange-500/20 [animation-delay:340ms] md:p-8">
          <Zap className="pointer-events-none absolute -right-4 -bottom-12 size-56 rotate-12 text-white/10" aria-hidden="true" />
          <h2 className="text-2xl font-bold tracking-tight md:text-3xl">{t.dashboard.boostTitle}</h2>
          <p className="mt-2 max-w-72 text-white/90">{t.dashboard.boostText}</p>
          <Link
            to="/boost"
            className="shine group mt-5 inline-flex h-11 items-center gap-1.5 rounded-full bg-white px-5 font-medium text-orange-600 transition hover:shadow-lg"
          >
            {t.dashboard.viewPlans}
            <ChevronRight className="size-4 transition group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="mt-10" aria-labelledby="my-listings">
          <div className="mb-5 flex items-center justify-between gap-4">
            <h2 id="my-listings" className="text-2xl font-bold tracking-tight text-primary">
              {t.common.myListings}
            </h2>
            {mine.length > 0 && (
              <Link to="/my-listings" className="group flex items-center gap-1 font-medium text-primary">
                {t.common.viewAll}
                <ChevronRight className="size-4 transition group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
            )}
          </div>
          {mine.length === 0 && status !== 'ready' ? (
            <ListingsStatus status={status} onRetry={reload} />
          ) : mine.length > 0 ? (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {mine.slice(0, 3).map((listing) => (
                <MyListingCard key={listing.id} listing={listing} />
              ))}
            </div>
          ) : (
            <EmptyListings />
          )}
        </section>
      </div>
    </main>
  )
}

export default DashboardPage
