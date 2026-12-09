import Footer from '../components/Footer.jsx'
import Hero from '../components/Hero.jsx'
import HowItWorks from '../components/HowItWorks.jsx'
import JoinBanner from '../components/JoinBanner.jsx'
import ListingSection from '../components/ListingSection.jsx'
import SellBanner from '../components/SellBanner.jsx'
import SponsoredCrops from '../components/SponsoredCrops.jsx'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { LoginPrompt } from '../components/ListingDialog.jsx'
import { usePublicListings } from '../lib/cropListings.js'
import { useT } from '../lib/i18n.js'

const WELCOME_DELAY_MS = 60_000
// Once per page load: a refresh starts the minute again; moving around the site does not.
let welcomeShown = false

// After a minute on the landing page, invite the visitor to log in or sign up.
function WelcomePrompt() {
  const [open, setOpen] = useState(false)
  const [params] = useSearchParams()
  useEffect(() => {
    if (welcomeShown) return
    const timer = setTimeout(() => {
      welcomeShown = true
      setOpen(true)
    }, WELCOME_DELAY_MS)
    return () => clearTimeout(timer)
  }, [])
  // If a crop's login pop-up is open at that moment, wait until it closes.
  if (!open || params.has('listing')) return null
  return <LoginPrompt welcome onClose={() => setOpen(false)} />
}

function LandingPage() {
  const t = useT()
  const { cards } = usePublicListings()
  const latest = [...cards].sort((a, b) => b.source.createdAt.localeCompare(a.source.createdAt)).slice(0, 6)
  return (
    <>
      <main>
        <Hero />
        <SponsoredCrops />
        {latest.length > 0 && <ListingSection title={t.landing.latest} linkLabel={t.common.viewAll} listings={latest} />}
        <SellBanner />
        <HowItWorks />
        <JoinBanner />
      </main>
      <Footer />
      <WelcomePrompt />
    </>
  )
}

export default LandingPage
