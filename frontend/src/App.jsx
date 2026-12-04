import { BadgeCheck } from 'lucide-react'
import Footer from './components/Footer.jsx'
import Header from './components/Header.jsx'
import Hero from './components/Hero.jsx'
import HowItWorks from './components/HowItWorks.jsx'
import JoinBanner from './components/JoinBanner.jsx'
import ListingSection from './components/ListingSection.jsx'
import SellBanner from './components/SellBanner.jsx'
import SponsoredCrops from './components/SponsoredCrops.jsx'
import { nearbyListings, verifiedListings } from './data/listings.js'

function App() {
  return (
    <>
      <Header />
      <main>
        <Hero />
        <SponsoredCrops />
        <ListingSection title="Nearby Listings" linkLabel="View All" listings={nearbyListings} />
        <ListingSection
          title="Verified Suppliers"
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

export default App
