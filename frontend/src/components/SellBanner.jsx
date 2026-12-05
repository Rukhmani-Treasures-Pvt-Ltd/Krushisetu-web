import { ArrowRight, ShoppingBag, Sprout, Wheat } from 'lucide-react'
import { Link } from 'react-router'
import { useT } from '../lib/i18n.js'
import Reveal from './Reveal.jsx'

function SellBanner() {
  const { landing } = useT()
  return (
    <section className="mx-auto max-w-screen-2xl px-4 pt-14 pb-16">
      <Reveal className="group relative isolate flex flex-col items-center overflow-hidden rounded-[32px] border border-primary bg-white p-8 text-center shadow-md shadow-black/5 transition duration-500 hover:shadow-xl hover:shadow-primary/10">
        <div className="absolute inset-0 -z-10 bg-linear-to-br from-primary-soft/80 via-white to-amber-50" aria-hidden="true" />
        <Wheat className="absolute -bottom-10 -left-6 -z-10 size-44 -rotate-12 text-primary/10 transition duration-700 group-hover:rotate-0" aria-hidden="true" />
        <Sprout className="absolute -top-8 -right-4 -z-10 size-36 rotate-12 text-amber-400/20 transition duration-700 group-hover:rotate-0" aria-hidden="true" />

        <h2 className="text-2xl font-bold tracking-tight text-foreground">{landing.sellTitle}</h2>
        <p className="mt-2 text-muted">{landing.sellText}</p>
        <Link
          to="/sell"
          className="group/button mt-6 flex h-12 items-center gap-2 rounded-full bg-primary px-8 font-semibold text-white shadow-md shadow-primary/20 transition duration-300 hover:-translate-y-0.5 hover:bg-primary/90 hover:shadow-lg hover:shadow-primary/30 active:translate-y-0"
        >
          <ShoppingBag className="size-4" aria-hidden="true" />
          {landing.sellButton}
          <ArrowRight className="size-4 transition duration-300 group-hover/button:translate-x-1" aria-hidden="true" />
        </Link>
      </Reveal>
    </section>
  )
}

export default SellBanner
