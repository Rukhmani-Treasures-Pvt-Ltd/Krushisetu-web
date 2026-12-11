import { Link } from 'react-router'
import { useT } from '../lib/i18n.js'
import { chooseLanguageFirst } from '../lib/language.js'
import Reveal from './Reveal.jsx'

function JoinBanner() {
  const { landing } = useT()
  const button = 'flex h-14 items-center rounded-[14px] px-8 text-sm font-medium transition duration-300 hover:-translate-y-0.5 active:translate-y-0'

  return (
    <section className="relative isolate overflow-hidden bg-stone-900 px-4 py-16 text-center font-body text-white">
      <div className="absolute top-0 left-1/2 -z-10 h-56 w-[36rem] max-w-full -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/30 blur-3xl" aria-hidden="true" />
      <div className="absolute -bottom-24 left-[15%] -z-10 size-56 animate-float rounded-full bg-amber-500/10 blur-3xl" aria-hidden="true" />
      <Reveal>
        <h2 className="font-heading text-3xl font-bold tracking-tight">{landing.joinTitle}</h2>
        <p className="mt-4 text-stone-300">{landing.joinText}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-4">
          <Link to={chooseLanguageFirst('/signup/farmer')} className={`${button} bg-primary-dark hover:bg-primary-dark/80 hover:shadow-lg hover:shadow-primary/30`}>
            {landing.imFarmer}
          </Link>
          <Link to={chooseLanguageFirst('/signup/buyer')} className={`${button} border border-white hover:bg-white hover:text-stone-900`}>
            {landing.imBuyer}
          </Link>
        </div>
      </Reveal>
    </section>
  )
}

export default JoinBanner
