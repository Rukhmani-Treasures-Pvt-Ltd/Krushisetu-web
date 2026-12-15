import { ChevronRight, ClipboardList, CreditCard, Phone, Sparkles, Star } from 'lucide-react'
import { Link } from 'react-router'
import CropCard from '../../components/CropCard.jsx'
import Reveal from '../../components/Reveal.jsx'
import { categories } from '../../data/categories.js'
import { contactCredits } from '../../lib/buyer.js'
import { useCategoryCounts, usePublicListings } from '../../lib/cropListings.js'
import { useT } from '../../lib/i18n.js'
import { useRecommendations } from '../../lib/recommend.js'
import { useSponsoredListings } from '../../lib/sponsored.js'

function SectionTitle({ icon, title, subtitle, t }) {
  return (
    <div className="mb-5 flex items-center justify-between gap-4">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-foreground">
          {icon}
          {title}
        </h2>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      <Link to="/explore" className="group flex shrink-0 items-center gap-1 text-sm font-medium text-foreground hover:text-primary">
        {t.common.viewAll}
        <ChevronRight className="size-4 transition group-hover:translate-x-0.5" aria-hidden="true" />
      </Link>
    </div>
  )
}

function RequirementBanner({ t }) {
  const text = t.req.home
  return (
    <Link
      to="/requirements/new"
      className="group flex animate-fade-up items-center gap-4 rounded-[28px] bg-linear-to-r from-primary to-emerald-600 p-5 text-white shadow-lg shadow-primary/20 transition hover:-translate-y-0.5 hover:shadow-xl"
    >
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-white/20">
        <ClipboardList className="size-6" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-semibold">{text.title}</span>
        <span className="block text-sm text-white/85">{text.text}</span>
      </span>
      <span className="hidden shrink-0 items-center gap-1 rounded-full bg-white px-4 py-2 text-sm font-semibold text-primary sm:flex">
        {text.action}
        <ChevronRight className="size-4 transition group-hover:translate-x-0.5" aria-hidden="true" />
      </span>
      <ChevronRight className="size-6 shrink-0 sm:hidden" aria-hidden="true" />
    </Link>
  )
}

function ContactsBanner({ t, credits }) {
  const text = t.buyer.home
  return (
    <section className="flex animate-fade-up flex-wrap items-center gap-4 rounded-2xl border-2 border-amber-200 bg-amber-50/60 p-4 sm:flex-nowrap">
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-amber-500 text-white">
        {credits > 0 ? <Phone className="size-5" aria-hidden="true" /> : <CreditCard className="size-5" aria-hidden="true" />}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="font-semibold text-amber-700">{credits > 0 ? text.creditsTitle(credits) : text.subscribeTitle}</h2>
        <p className="text-sm text-amber-700/80">{credits > 0 ? text.creditsText : text.subscribeText}</p>
      </div>
      <Link
        to="/plans"
        className="shine ml-auto rounded-full bg-amber-500 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-amber-500/20 transition hover:-translate-y-0.5 hover:bg-amber-600"
      >
        {credits > 0 ? text.buyMore : text.subscribe}
      </Link>
    </section>
  )
}

// Home page for a signed-in buyer.
function BuyerHomePage({ account }) {
  const t = useT()
  const { cards, status } = usePublicListings()
  const counts = useCategoryCounts()
  // Smart Boost: one per farmer, ordered for this buyer, turns change every hour (not just the newest four).
  const { cards: sponsored } = useSponsoredListings(4)
  // Algorithm 6: the buyer's interests (or popular listings near them while nothing is learned).
  const { cards: recommended, basedOn } = useRecommendations(account, 8)
  const rec = t.interests.rec
  const reasons = basedOn
    ? [...basedOn.items.map((key) => t.interests.crops[key] ?? key), ...basedOn.categories.map((key) => t.exploreCategories[key] ?? key)].slice(0, 3)
    : []
  const recent = [...cards].sort((a, b) => b.source.createdAt.localeCompare(a.source.createdAt)).slice(0, 8)

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#fafbfa]">
      <div className="mx-auto max-w-6xl space-y-10 px-4 py-6 md:py-8">
        <ContactsBanner t={t} credits={contactCredits(account)} />

        {/* Phones: two rows that scroll sideways. */}
        <nav aria-label={t.explore.categories} className="-mx-4 grid snap-x scroll-px-4 auto-cols-[11.5rem] grid-flow-col grid-rows-2 gap-3 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-3 sm:grid-rows-none sm:overflow-visible sm:px-0 sm:py-0 lg:grid-cols-5">
          {categories.map(({ id, icon: Icon, color }, i) => (
            <Link
              key={id}
              to={`/explore?category=${id}`}
              style={{ animationDelay: `${i * 30}ms` }}
              className="group flex snap-start animate-fade-up items-center gap-3 rounded-full bg-white p-1.5 pr-4 shadow-sm ring-1 ring-card-line transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <span className={`grid size-11 shrink-0 place-items-center rounded-full transition group-hover:scale-110 ${color}`}>
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="line-clamp-2 block text-sm leading-tight font-medium text-foreground">{t.exploreCategories[id]}</span>
                <span className="block text-[11px] text-muted">{t.explore.categoryCount(counts[id].toLocaleString('en-IN'))}</span>
              </span>
            </Link>
          ))}
        </nav>

        <RequirementBanner t={t} />

        {sponsored.length > 0 && (
        <section aria-label={t.landing.sponsored}>
          <SectionTitle t={t} title={t.landing.sponsored} icon={<Star className="size-5 fill-amber-400 text-amber-400" aria-hidden="true" />} />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {sponsored.map((listing, i) => (
              <Reveal key={listing.id} delay={i * 70} className="h-full">
                <CropCard listing={listing} sponsored />
              </Reveal>
            ))}
          </div>
        </section>
        )}

        {recommended.length > 0 && (
          <section aria-labelledby="recommended-title">
            <SectionTitle
              t={t}
              title={<span id="recommended-title">{reasons.length > 0 ? rec.title : rec.popularTitle}</span>}
              subtitle={reasons.length > 0 ? rec.because(reasons) : rec.popularText}
              icon={<Sparkles className="size-5 text-primary" aria-hidden="true" />}
            />
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {recommended.map((listing, i) => (
                <Reveal key={listing.id} delay={(i % 4) * 70} className="h-full">
                  <CropCard listing={listing} />
                </Reveal>
              ))}
            </div>
          </section>
        )}

        <section aria-label={t.buyer.home.recent}>
          <SectionTitle t={t} title={t.buyer.home.recent} />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {recent.map((listing, i) => (
              <Reveal key={listing.id} delay={(i % 4) * 70} className="h-full">
                <CropCard listing={listing} />
              </Reveal>
            ))}
          </div>
          {recent.length === 0 && (
            <p role="status" className="rounded-[28px] bg-white px-6 py-10 text-center text-muted ring-1 ring-card-line">
              {status === 'loading' || status === 'idle' ? t.explore.loading : status === 'error' ? t.explore.loadError : t.explore.empty}
            </p>
          )}
        </section>
      </div>
    </main>
  )
}

export default BuyerHomePage
