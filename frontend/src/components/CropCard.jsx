import { useState } from 'react'
import { BadgeCheck, Heart, MapPin, MessageCircle, Phone, Sprout, Star, Truck } from 'lucide-react'
import { Link } from 'react-router'
import { useTilt } from '../lib/motion.js'

const pill = 'flex h-[21px] items-center gap-1 rounded-full bg-white/90 px-2.5 text-[10px] font-semibold'
const contactButton =
  'flex h-9 flex-1 items-center justify-center gap-2 rounded-2xl text-xs font-semibold text-white shadow-sm transition duration-300 hover:-translate-y-0.5 hover:opacity-90 hover:shadow-md active:scale-95'

function CropCard({ listing, sponsored = false, row = false }) {
  const [saved, setSaved] = useState(false)
  const tilt = useTilt(5)
  const { name, variety, image, grade, price, quantity, location, distance, delivery, seller } = listing
  const rowGap = sponsored ? 'mt-2' : 'mt-3'

  return (
    <article
      ref={row ? undefined : tilt}
      className={`group relative h-full overflow-hidden rounded-[32px] border border-card-line bg-white shadow-sm hover:shadow-xl hover:shadow-black/10 ${row ? 'transition duration-300 hover:-translate-y-1 sm:flex' : 'tilt'}`}
    >
      <div className={`relative aspect-4/3 overflow-hidden bg-primary-soft ${row ? 'sm:aspect-auto sm:w-64 sm:shrink-0' : ''}`}>
        {image ? (
          <img src={image} alt={name} loading="lazy" className="absolute inset-0 size-full object-cover transition duration-700 ease-out group-hover:scale-105" />
        ) : (
          <Sprout className="absolute inset-0 m-auto size-12 text-primary/40" aria-hidden="true" />
        )}

        {sponsored ? (
          <span className="absolute top-3 left-4 flex h-[22px] items-center gap-1 rounded-full bg-sponsored px-3 text-xs font-bold text-white shadow-sm">
            <Star className="size-3 fill-current" aria-hidden="true" />
            Sponsored
          </span>
        ) : (
          <div className="absolute top-3 left-3 flex flex-col items-start gap-1.5">
            {seller.verified && (
              <span className={`${pill} text-primary`}>
                <BadgeCheck className="size-3" aria-hidden="true" />
                Verified
              </span>
            )}
            {delivery && (
              <span className={`${pill} text-foreground`}>
                <Truck className="size-3" aria-hidden="true" />
                Delivery
              </span>
            )}
          </div>
        )}

        <button
          type="button"
          aria-label={`Save ${name}`}
          aria-pressed={saved}
          onClick={() => setSaved((value) => !value)}
          className="absolute top-3 right-3 grid size-8 place-items-center rounded-full bg-white/90 text-muted shadow-sm transition hover:scale-110 hover:bg-white active:scale-90"
        >
          <Heart key={saved} className={`size-4 ${saved ? 'animate-pop fill-red-500 text-red-500' : ''}`} aria-hidden="true" />
        </button>

        <span className={`${pill} absolute right-3 bottom-3 text-muted`}>Grade {grade}</span>
      </div>

      <div className="min-w-0 flex-1 p-4 text-sm text-muted">
        <h3 className="truncate text-base font-semibold tracking-tight text-foreground">{name}</h3>
        <p>{variety}</p>

        <div className={`${rowGap} flex items-baseline justify-between gap-2`}>
          <p>
            <span className="text-xl font-bold text-primary">₹{price.toLocaleString('en-IN')}</span>/Quintal
          </p>
          <p>{quantity} Quintal</p>
        </div>

        <div className={`${rowGap} flex items-center justify-between gap-2`}>
          <p className="flex items-center gap-1">
            <MapPin className="size-3.5" aria-hidden="true" />
            {location}
          </p>
          <p>{distance} km</p>
        </div>

        <div className={`${rowGap} flex items-center gap-2 border-t border-card-line pt-2`}>
          {seller.photo ? (
            <img src={seller.photo} alt="" loading="lazy" className="size-8 shrink-0 rounded-full" />
          ) : (
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary" aria-hidden="true">
              {seller.name[0]}
            </span>
          )}
          <div>
            <p className="flex items-center gap-1 font-medium text-foreground">
              {seller.name}
              {seller.verified && <BadgeCheck className="size-3.5 text-primary" role="img" aria-label="Verified seller" />}
            </p>
            <p className="flex items-center text-xs">
              <Star className="mr-0.5 size-3 fill-amber-400 text-amber-400" role="img" aria-label="Rating" />
              {seller.rating}
              <span className="mx-2" aria-hidden="true">•</span>
              {seller.deals} deals
            </p>
          </div>
        </div>

        {!sponsored && (
          <div className="mt-5 flex gap-2">
            <Link to="/login" aria-label={`Call ${seller.name}`} className={`${contactButton} bg-primary`}>
              <Phone className="size-4" aria-hidden="true" />
              Call
            </Link>
            <Link to="/login" aria-label={`WhatsApp ${seller.name}`} className={`${contactButton} bg-whatsapp`}>
              <MessageCircle className="size-4" aria-hidden="true" />
              WhatsApp
            </Link>
          </div>
        )}
      </div>
      {!row && <span className="tilt-glare" aria-hidden="true" />}
    </article>
  )
}

export default CropCard
