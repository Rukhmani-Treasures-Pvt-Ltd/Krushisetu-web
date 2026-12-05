import { Phone, Store, TrendingUp, Users } from 'lucide-react'
import { useT } from '../lib/i18n.js'
import Reveal from './Reveal.jsx'

const stepIcons = [Store, Users, Phone, TrendingUp]

function HowItWorks() {
  const { landing } = useT()
  return (
    <section id="how-it-works" className="mb-8 bg-white px-4 py-16 text-center font-body text-slate-500">
      <Reveal>
        <h2 className="font-heading text-3xl font-bold tracking-tight text-slate-900">{landing.howTitle}</h2>
        <p className="mt-2">{landing.howText}</p>
      </Reveal>

      <ol className="relative mx-auto mt-12 grid max-w-6xl gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
        <div className="absolute top-8 right-[12.5%] left-[12.5%] hidden border-t-2 border-dashed border-green-200 lg:block" aria-hidden="true" />
        {landing.steps.map(({ title, text }, i) => {
          const Icon = stepIcons[i]
          return (
            <Reveal as="li" key={i} delay={i * 120} className="group relative">
              <span className="relative mx-auto mb-4 grid size-16 place-items-center rounded-full bg-green-100 text-primary-dark ring-8 ring-white transition duration-300 group-hover:-translate-y-1 group-hover:bg-primary-dark group-hover:text-white group-hover:shadow-lg group-hover:shadow-primary/20">
                <Icon className="size-8" aria-hidden="true" />
                <span className="absolute -top-1 -right-1 grid size-6 place-items-center rounded-full bg-primary-dark font-heading text-xs font-bold text-white ring-2 ring-white">
                  {i + 1}
                </span>
              </span>
              <h3 className="font-heading font-semibold tracking-tight text-slate-900">{title}</h3>
              <p className="mt-1 text-sm">{text}</p>
            </Reveal>
          )
        })}
      </ol>
    </section>
  )
}

export default HowItWorks
