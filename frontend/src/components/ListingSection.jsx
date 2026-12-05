import CropCard from './CropCard.jsx'
import Reveal from './Reveal.jsx'
import SectionHeading from './SectionHeading.jsx'

function ListingSection({ listings, ...heading }) {
  return (
    <section className="mx-auto max-w-screen-2xl px-4 pt-8">
      <SectionHeading {...heading} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {listings.map((listing, i) => (
          <Reveal key={listing.id} delay={i * 100} className="h-full">
            <CropCard listing={listing} />
          </Reveal>
        ))}
      </div>
    </section>
  )
}

export default ListingSection
