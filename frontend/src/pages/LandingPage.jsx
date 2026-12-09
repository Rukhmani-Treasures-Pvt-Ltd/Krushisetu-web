import Footer from '../components/Footer.jsx'
import Hero from '../components/Hero.jsx'
import HowItWorks from '../components/HowItWorks.jsx'
import JoinBanner from '../components/JoinBanner.jsx'
import ListingSection from '../components/ListingSection.jsx'
import SellBanner from '../components/SellBanner.jsx'
import SponsoredCrops from '../components/SponsoredCrops.jsx'
import { usePublicListings } from '../lib/cropListings.js'
import { useT } from '../lib/i18n.js'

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
    </>
  )
}

export default LandingPage
