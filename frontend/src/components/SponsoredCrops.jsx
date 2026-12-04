import { Sparkles } from 'lucide-react'
import { sponsoredListings } from '../data/listings.js'
import CropCard from './CropCard.jsx'
import SectionHeading from './SectionHeading.jsx'

function SponsoredCrops() {
  return (
    <section className="bg-sponsored-soft pt-12 pb-14">
      <div className="mx-auto max-w-screen-2xl px-4">
        <SectionHeading title="Sponsored Crops" icon={<Sparkles className="size-5 text-amber-400" aria-hidden="true" />} />
        <ul
          tabIndex={0}
          aria-label="Sponsored crops"
          className="-mx-4 -mt-2 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pt-2 pb-4 [scrollbar-width:none]"
        >
          {sponsoredListings.map((listing) => (
            <li key={listing.id} className="w-72 shrink-0 snap-start">
              <CropCard listing={listing} sponsored />
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export default SponsoredCrops
