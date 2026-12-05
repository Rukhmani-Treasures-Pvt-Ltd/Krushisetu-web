import { BadgeCheck } from 'lucide-react'
import Footer from '../components/Footer.jsx'
import Hero from '../components/Hero.jsx'
import HowItWorks from '../components/HowItWorks.jsx'
import JoinBanner from '../components/JoinBanner.jsx'
import ListingSection from '../components/ListingSection.jsx'
import SellBanner from '../components/SellBanner.jsx'
import SponsoredCrops from '../components/SponsoredCrops.jsx'
import { nearbyListings, verifiedListings } from '../data/listings.js'
import { useT } from '../lib/i18n.js'

function LandingPage() {
  const t = useT()
  return (
    <>
      <main>
        <Hero />
        <SponsoredCrops />
        <ListingSection title={t.landing.nearby} linkLabel={t.common.viewAll} listings={nearbyListings} />
        <ListingSection
          title={t.landing.verified}
          icon={<BadgeCheck className="size-5 text-primary" aria-hidden="true" />}
          listings={verifiedListings}
        />
        <SellBanner />
        <HowItWorks />
        <JoinBanner />
      </main>
      <Footer />
    </>
  )
}

export default LandingPage
