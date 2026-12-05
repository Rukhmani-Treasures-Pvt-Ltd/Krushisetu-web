import { ArrowRight, BadgeCheck, Phone, Search, ShoppingBag, Sprout, Truck, Wheat } from 'lucide-react'
import { Form, Link } from 'react-router'
import { useT } from '../lib/i18n.js'
import { useTilt } from '../lib/motion.js'

const actions = [
  { key: 'sell', href: '/sell', icon: ShoppingBag, iconClass: 'bg-primary-soft text-primary' },
  { key: 'buy', href: '/explore', icon: Wheat, iconClass: 'bg-[#fdf2d2] text-[#4a3000]' },
]

// Search terms stay in English because listing data is in English; only the chip label is translated.
const popular = ['Tomato', 'Onion', 'Wheat', 'Rice']

const perkIcons = [BadgeCheck, Truck, Phone]

// Staggered entrance: each block fades up a little after the one before.
const enter = (step) => ({ animationDelay: `${step * 90}ms` })

function ActionCard({ title, text, href, icon: Icon, iconClass }) {
  const tilt = useTilt(8)
  return (
    <Link
      ref={tilt}
      to={href}
      className="tilt group relative flex flex-col items-center overflow-hidden rounded-[32px] border border-card-line bg-white p-4 shadow-sm hover:border-primary/30 hover:shadow-xl hover:shadow-primary/10"
    >
      <span className={`mb-3 grid size-12 place-items-center rounded-full transition duration-300 group-hover:scale-110 group-hover:rotate-6 ${iconClass}`}>
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <span className="flex items-center gap-1 text-sm font-semibold text-foreground">
        {title}
        <ArrowRight className="size-3.5 -translate-x-1 opacity-0 transition duration-300 group-hover:translate-x-0 group-hover:opacity-100" aria-hidden="true" />
      </span>
      <span className="text-xs text-muted">{text}</span>
      <span className="tilt-glare" aria-hidden="true" />
    </Link>
  )
}

function Hero() {
  const { hero } = useT()
  return (
    <section className="relative isolate overflow-hidden px-4 py-16 md:py-28">
      <div className="pointer-events-none absolute inset-0 -z-20" aria-hidden="true">
        <div className="absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black_10%,transparent_65%)] bg-[radial-gradient(#dfe5df_1px,transparent_1px)] [background-size:22px_22px]" />
        <div className="absolute top-48 -left-16 size-72 animate-float rounded-full bg-primary/15 blur-3xl" />
        <div className="absolute -top-16 right-[8%] size-80 animate-float rounded-full bg-amber-200/40 blur-3xl [animation-delay:-6s]" />
        <div className="absolute bottom-0 left-[45%] size-64 animate-float rounded-full bg-carbon/10 blur-3xl [animation-delay:-11s]" />
        <div className="absolute top-0 left-1/2 h-[28rem] w-[56rem] max-w-full -translate-x-1/2 bg-[radial-gradient(closest-side,rgb(22_162_73/0.09),transparent)]" />
      </div>

      <div className="relative mx-auto max-w-xl text-center">
        <p
          style={enter(0)}
          className="mb-5 inline-flex animate-fade-up items-center gap-2 rounded-full border border-primary/20 bg-white/80 px-3 py-1 text-xs font-semibold text-primary shadow-sm backdrop-blur"
        >
          <span className="relative flex size-2">
            <span className="absolute inset-0 animate-ping rounded-full bg-primary/60" />
            <span className="relative size-2 rounded-full bg-primary" />
          </span>
          <Sprout className="size-3.5" aria-hidden="true" />
          {hero.badge}
        </p>

        <h1 style={enter(1)} className="animate-fade-up text-4xl font-bold tracking-tight text-foreground md:-mx-8 md:text-5xl md:leading-tight">
          {hero.titleStart}{' '}
          <span className="relative inline-block">
            <span className="animate-shimmer bg-[linear-gradient(90deg,#16a249,#2fc463,#84d96b,#2fc463,#16a249)] bg-[length:200%_auto] bg-clip-text text-transparent">
              {hero.titleHighlight}
            </span>
            <svg viewBox="0 0 200 12" preserveAspectRatio="none" className="absolute -bottom-2 left-0 h-2.5 w-full text-primary/40" aria-hidden="true">
              <path
                d="M2 9 C 50 2, 150 2, 198 8"
                fill="none"
                stroke="currentColor"
                strokeWidth="4"
                strokeLinecap="round"
                pathLength="1"
                className="animate-[draw_0.9s_0.6s_ease-out_forwards] [stroke-dasharray:1] [stroke-dashoffset:1]"
              />
            </svg>
          </span>{' '}
          <span className="md:block">{hero.titleEnd}</span>
        </h1>
        <p style={enter(2)} className="mt-4 animate-fade-up text-base text-muted md:text-lg md:leading-7">
          {hero.subtitle}
        </p>

        <div style={enter(3)} className="animate-fade-up">
          <Form
            role="search"
            action="/explore"
            className="group mt-10 flex h-14 items-center gap-3 rounded-full bg-white pr-3 pl-4 shadow-lg ring-primary/40 shadow-black/10 transition-shadow duration-300 focus-within:shadow-xl focus-within:ring-2 focus-within:shadow-primary/15"
          >
            <Search className="size-5 shrink-0 text-muted transition-colors group-focus-within:text-primary" aria-hidden="true" />
            <input
              type="search"
              name="q"
              aria-label={hero.searchLabel}
              placeholder={hero.searchPlaceholder}
              className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
            />
            <button
              type="submit"
              className="shine h-9 rounded-full bg-primary px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-primary/90 hover:shadow-md active:scale-95"
            >
              {hero.search}
            </button>
          </Form>
          <p className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs text-muted">
            {hero.popular}
            {popular.map((crop) => (
              <Link
                key={crop}
                to={`/explore?q=${crop}`}
                className="rounded-full border border-card-line bg-white/80 px-3 py-1 font-medium text-foreground transition hover:border-primary/40 hover:bg-primary-soft hover:text-primary"
              >
                {hero.popularCrops[crop]}
              </Link>
            ))}
          </p>
        </div>

        <div style={enter(4)} className="mt-8 grid animate-fade-up grid-cols-2 gap-4 md:gap-6">
          {actions.map(({ key, ...action }) => (
            <ActionCard key={key} {...action} title={hero[`${key}Crop`]} text={hero[`${key}Text`]} />
          ))}
        </div>

        <ul style={enter(5)} className="mt-8 flex animate-fade-up flex-wrap justify-center gap-2">
          {hero.perks.map((text, index) => {
            const Icon = perkIcons[index]
            return (
              <li key={text} className="flex items-center gap-1.5 rounded-full bg-white/70 px-3 py-1.5 text-xs font-medium text-muted shadow-sm ring-1 ring-card-line backdrop-blur">
                <Icon className="size-3.5 text-primary" aria-hidden="true" />
                {text}
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

export default Hero
