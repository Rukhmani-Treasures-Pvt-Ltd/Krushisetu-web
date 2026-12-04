import { Search, ShoppingBag, Wheat } from 'lucide-react'

const actions = [
  { title: 'Sell Crop', text: 'List in 60 secs', href: '#sell', icon: ShoppingBag, iconClass: 'bg-primary-soft text-primary' },
  { title: 'Buy Crop', text: 'Browse listings', href: '#explore', icon: Wheat, iconClass: 'bg-[#fdf2d2] text-[#4a3000]' },
]

function Hero() {
  return (
    <section className="relative overflow-hidden px-4 py-16 md:py-28">
      <div className="absolute top-64 left-11 hidden size-32 rounded-full bg-primary/10 blur-2xl xl:block" aria-hidden="true" />

      <div className="relative mx-auto max-w-xl text-center">
        <h1 className="text-4xl font-bold tracking-tight text-foreground md:-mx-8 md:text-5xl md:leading-none">
          India's Trusted{' '}
          <span className="bg-linear-to-r from-[#1cb353] to-[#21c05b] bg-clip-text text-transparent">Agriculture</span>{' '}
          <span className="md:block">Farmer Bridge</span>
        </h1>
        <p className="mt-4 text-base text-muted md:text-lg md:leading-7">
          Connect directly with farmers & buyers. No middlemen, best prices.
        </p>

        {/* Search has nowhere to go until the Explore page is built. */}
        <form
          role="search"
          onSubmit={(event) => event.preventDefault()}
          className="mt-10 flex h-14 items-center gap-3 rounded-full bg-white pr-3 pl-4 shadow-lg shadow-black/10 focus-within:ring-2 focus-within:ring-primary"
        >
          <Search className="size-5 shrink-0 text-muted" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search crops"
            placeholder="Search crops..."
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
          />
          <button
            type="submit"
            className="h-9 rounded-full bg-primary px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-primary/90"
          >
            Search
          </button>
        </form>

        <div className="mt-8 grid grid-cols-2 gap-4 md:gap-6">
          {actions.map(({ title, text, href, icon: Icon, iconClass }) => (
            <a
              key={title}
              href={href}
              className="flex flex-col items-center rounded-[32px] border border-card-line bg-white p-4 shadow-sm transition hover:shadow-md"
            >
              <span className={`mb-3 grid size-12 place-items-center rounded-full ${iconClass}`}>
                <Icon className="size-6" aria-hidden="true" />
              </span>
              <span className="text-sm font-semibold text-foreground">{title}</span>
              <span className="text-xs text-muted">{text}</span>
            </a>
          ))}
        </div>
      </div>
    </section>
  )
}

export default Hero
