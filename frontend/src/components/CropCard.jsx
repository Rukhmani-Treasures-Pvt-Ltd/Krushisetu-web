import { useState } from 'react'
import { BadgeCheck, Heart, MapPin, MessageCircle, Phone, Star, Truck } from 'lucide-react'

const pill = 'flex h-[21px] items-center gap-1 rounded-full bg-white/90 px-2.5 text-[10px] font-semibold'
const contactButton =
  'flex h-9 flex-1 items-center justify-center gap-2 rounded-2xl text-xs font-semibold text-white shadow-sm transition hover:opacity-90'

function CropCard({ listing, sponsored = false }) {
  const [saved, setSaved] = useState(false)
  const { name, variety, image, grade, price, quantity, location, distance, delivery, seller } = listing
  const rowGap = sponsored ? 'mt-2' : 'mt-3'

  return (
    <article className="overflow-hidden rounded-[32px] border border-card-line bg-white shadow-sm">
      <div className="relative aspect-4/3 bg-neutral-200">
        <img src={image} alt={name} loading="lazy" className="size-full object-cover" />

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
          className="absolute top-3 right-3 grid size-8 place-items-center rounded-full bg-white/90 text-muted transition hover:bg-white"
        >
          <Heart className={`size-4 ${saved ? 'fill-red-500 text-red-500' : ''}`} aria-hidden="true" />
        </button>

        <span className={`${pill} absolute right-3 bottom-3 text-muted`}>Grade {grade}</span>
      </div>

      <div className="p-4 text-sm text-muted">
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
          <span className="size-8 shrink-0 rounded-full bg-[#c4c4c4]" />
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
            <a href="#login" aria-label={`Call ${seller.name}`} className={`${contactButton} bg-primary`}>
              <Phone className="size-4" aria-hidden="true" />
              Call
            </a>
            <a href="#login" aria-label={`WhatsApp ${seller.name}`} className={`${contactButton} bg-whatsapp`}>
              <MessageCircle className="size-4" aria-hidden="true" />
              WhatsApp
            </a>
          </div>
        )}
      </div>
    </article>
  )
}

export default CropCard
