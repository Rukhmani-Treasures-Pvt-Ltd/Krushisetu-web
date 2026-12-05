import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react'
import { sponsoredListings } from '../data/listings.js'
import { isBoosted } from '../lib/boost.js'
import { toCardListing, usePublishedListings } from '../lib/cropListings.js'
import { useT } from '../lib/i18n.js'
import CropCard from './CropCard.jsx'
import Reveal from './Reveal.jsx'
import SectionHeading from './SectionHeading.jsx'

const arrow =
  'hidden size-8 place-items-center rounded-full border border-card-line bg-white text-foreground shadow-sm transition hover:border-primary hover:text-primary active:scale-90 disabled:pointer-events-none disabled:opacity-40 md:grid'

function SponsoredCrops() {
  const t = useT()
  const published = usePublishedListings()
  // Farmers' boosted listings come first, then the sample sponsored crops.
  const items = [...published.filter(isBoosted).map(toCardListing), ...sponsoredListings]
  const rail = useRef(null)
  const [edges, setEdges] = useState({ start: true, end: false })

  function updateEdges() {
    const el = rail.current
    setEdges({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 })
  }

  useEffect(() => {
    updateEdges()
    window.addEventListener('resize', updateEdges)
    return () => window.removeEventListener('resize', updateEdges)
  }, [])

  const scroll = (direction) => rail.current.scrollBy({ left: direction * rail.current.clientWidth * 0.8, behavior: 'smooth' })

  return (
    <section className="bg-sponsored-soft pt-12 pb-14">
      <div className="mx-auto max-w-screen-2xl px-4">
        <SectionHeading
          title={t.landing.sponsored}
          icon={<Sparkles className="size-5 animate-pulse text-amber-400" aria-hidden="true" />}
          actions={
            <>
              <button type="button" aria-label={t.landing.scrollLeft} disabled={edges.start} onClick={() => scroll(-1)} className={arrow}>
                <ChevronLeft className="size-4" aria-hidden="true" />
              </button>
              <button type="button" aria-label={t.landing.scrollRight} disabled={edges.end} onClick={() => scroll(1)} className={arrow}>
                <ChevronRight className="size-4" aria-hidden="true" />
              </button>
            </>
          }
        />
        <Reveal className="relative">
          <ul
            ref={rail}
            onScroll={updateEdges}
            tabIndex={0}
            aria-label={t.landing.sponsored}
            className="-mx-4 -mt-2 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pt-2 pb-4 [scrollbar-width:none]"
          >
            {items.map((listing) => (
              <li key={listing.id} className="w-72 shrink-0 snap-start">
                <CropCard listing={listing} sponsored />
              </li>
            ))}
          </ul>
          <div
            className={`pointer-events-none absolute inset-y-0 -left-4 w-12 bg-linear-to-r from-sponsored-soft transition-opacity duration-300 ${edges.start ? 'opacity-0' : 'opacity-100'}`}
            aria-hidden="true"
          />
          <div
            className={`pointer-events-none absolute inset-y-0 -right-4 w-12 bg-linear-to-l from-sponsored-soft transition-opacity duration-300 ${edges.end ? 'opacity-0' : 'opacity-100'}`}
            aria-hidden="true"
          />
        </Reveal>
      </div>
    </section>
  )
}

export default SponsoredCrops
