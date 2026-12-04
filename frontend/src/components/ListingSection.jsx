import CropCard from './CropCard.jsx'
import SectionHeading from './SectionHeading.jsx'

function ListingSection({ listings, ...heading }) {
  return (
    <section className="mx-auto max-w-screen-2xl px-4 pt-8">
      <SectionHeading {...heading} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {listings.map((listing) => (
          <CropCard key={listing.id} listing={listing} />
        ))}
      </div>
    </section>
  )
}

export default ListingSection
