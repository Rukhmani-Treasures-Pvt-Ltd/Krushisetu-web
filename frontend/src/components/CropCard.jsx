import { BadgeCheck, Heart, Lock, MapPin, MessageCircle, Phone, Sprout, Star, Truck, UserRound } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { listingTitle } from '../data/sellOptions.js'
import { useAccount } from '../lib/account.js'
import { findContact, hiddenNameHint, sellerName as nameOf, toggleSaved, useContacts, useSaved } from '../lib/buyer.js'
import { useT } from '../lib/i18n.js'
import { useTilt } from '../lib/motion.js'
import { useListingLink } from '../lib/listingLink.js'

const pill = 'flex h-[21px] items-center gap-1 rounded-full bg-white/90 px-2.5 text-[10px] font-semibold'
const contactButton =
  'flex h-9 flex-1 items-center justify-center gap-2 rounded-2xl text-xs font-semibold text-white shadow-sm transition duration-300 hover:-translate-y-0.5 hover:opacity-90 hover:shadow-md active:scale-95'

function CropCard({ listing, sponsored = false, row = false }) {
  const t = useT()
  const account = useAccount()
  const navigate = useNavigate()
  const open = useListingLink()
  // Signed-out visitors get the login pop-up from the same link. Clicks on sponsored cards are
  // marked, so the farmer's boost report can show how many buyers opened it (click rate).
  const openLink = open(listing.id, { from: sponsored || listing.sponsored ? 'sponsored' : undefined })
  const saved = useSaved(account).ids.has(listing.id)
  const contact = findContact(useContacts(account).contacts, listing)
  const tilt = useTilt(5)
  const { image, grade, price, quantity, location, distance, delivery, seller, source } = listing
  // Farmers' own listings carry their source, so the crop name and group can be translated.
  const name = source ? listingTitle(source, t.categories[source.category]) : listing.name
  const variety = source ? (t.exploreCategories[listing.category] ?? listing.variety) : listing.variety
  const unit = t.units[listing.unitId ?? 'quintal']
  const priceUnit = t.units[listing.priceUnitId ?? listing.unitId ?? 'quintal']
  // The name stays private until this buyer gets the farmer's number.
  const knownName = nameOf(listing, contact)
  const sellerName = knownName ?? t.card.farmer
  const rowGap = sponsored ? 'mt-2' : 'mt-3'

  return (
    <article
      ref={row ? undefined : tilt}
      className={`group relative h-full overflow-hidden rounded-[32px] border border-card-line bg-white shadow-sm hover:shadow-xl hover:shadow-black/10 ${row ? 'transition duration-300 hover:-translate-y-1 sm:flex' : 'tilt'}`}
    >
      <Link {...openLink} aria-label={t.buyer.dialog.open(name)} className="absolute inset-0 z-[1] rounded-[32px]" />
      <div className={`relative aspect-4/3 overflow-hidden bg-primary-soft ${row ? 'sm:aspect-auto sm:w-64 sm:shrink-0' : ''}`}>
        {image ? (
          <img src={image} alt={name} loading="lazy" className="absolute inset-0 size-full object-cover transition duration-700 ease-out group-hover:scale-105" />
        ) : (
          <Sprout className="absolute inset-0 m-auto size-12 text-primary/40" aria-hidden="true" />
        )}

        {sponsored ? (
          <span className="absolute top-3 left-4 flex h-[22px] items-center gap-1 rounded-full bg-sponsored px-3 text-xs font-bold text-white shadow-sm">
            <Star className="size-3 fill-current" aria-hidden="true" />
            {t.card.sponsored}
          </span>
        ) : (
          <div className="absolute top-3 left-3 flex flex-col items-start gap-1.5">
            {listing.sponsored && (
              <span className={`${pill} bg-sponsored! text-white`}>
                <Star className="size-3 fill-current" aria-hidden="true" />
                {t.card.sponsored}
              </span>
            )}
            {seller.verified && (
              <span className={`${pill} text-primary`}>
                <BadgeCheck className="size-3" aria-hidden="true" />
                {t.card.verified}
              </span>
            )}
            {delivery && (
              <span className={`${pill} text-foreground`}>
                <Truck className="size-3" aria-hidden="true" />
                {t.card.delivery}
              </span>
            )}
          </div>
        )}

        <button
          type="button"
          aria-label={t.card.save(name)}
          aria-pressed={saved}
          onClick={() => (account ? toggleSaved(listing) : navigate(openLink.to, { state: openLink.state, preventScrollReset: true }))}
          className="absolute top-3 right-3 z-[2] grid size-8 place-items-center rounded-full bg-white/90 text-muted shadow-sm transition hover:scale-110 hover:bg-white active:scale-90"
        >
          <Heart key={saved} className={`size-4 ${saved ? 'animate-pop fill-red-500 text-red-500' : ''}`} aria-hidden="true" />
        </button>

        <span className={`${pill} absolute right-3 bottom-3 text-muted`}>{t.listing.grade(t.grades[grade] ?? grade)}</span>
      </div>

      <div className="min-w-0 flex-1 p-4 text-sm text-muted">
        <h3 className="truncate text-base font-semibold tracking-tight text-foreground">{name}</h3>
        <p>{variety}</p>

        <div className={`${rowGap} flex items-baseline justify-between gap-2`}>
          <p>
            <span className="text-xl font-bold text-primary">₹{price.toLocaleString('en-IN')}</span>/{priceUnit}
          </p>
          <p>
            {quantity} {unit}
          </p>
        </div>

        <div className={`${rowGap} flex items-center justify-between gap-2`}>
          <p className="flex items-center gap-1">
            <MapPin className="size-3.5" aria-hidden="true" />
            {location}
          </p>
          {distance != null && <p>{distance} {t.card.km}</p>}
        </div>

        <div className={`${rowGap} flex items-center gap-2 border-t border-card-line pt-2`}>
          {seller.photo ? (
            <img src={seller.photo} alt="" loading="lazy" className="size-8 shrink-0 rounded-full" />
          ) : (
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary" aria-hidden="true">
              {knownName ? knownName[0] : <UserRound className="size-4" />}
            </span>
          )}
          <div>
            <p className="flex items-center gap-1 font-medium text-foreground">
              {sellerName}
              {seller.verified && <BadgeCheck className="size-3.5 text-primary" role="img" aria-label={t.card.verifiedSeller} />}
            </p>
            {!knownName ? (
              <p className="flex items-center gap-1 text-xs">
                <Lock className="size-3" aria-hidden="true" />
                {hiddenNameHint(t.card, account)}
              </p>
            ) : seller.rating != null ? (
              <p className="flex items-center text-xs">
                <Star className="mr-0.5 size-3 fill-amber-400 text-amber-400" role="img" aria-label={t.card.rating} />
                {seller.rating}
                <span className="mx-2" aria-hidden="true">•</span>
                {t.card.deals(seller.deals)}
              </p>
            ) : (
              <p className="text-xs">{t.card.newSeller}</p>
            )}
          </div>
        </div>

        {!sponsored && (
          <div className="relative z-[2] mt-5 flex gap-2">
            {contact ? (
              <>
                <a href={`tel:${contact.phone}`} aria-label={t.card.callLabel(sellerName)} className={`${contactButton} bg-primary`}>
                  <Phone className="size-4" aria-hidden="true" />
                  {t.card.call}
                </a>
                <a
                  href={`https://wa.me/${contact.phone.replace(/\D/g, '')}?text=${encodeURIComponent(t.buyer.dialog.whatsappText(name))}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t.card.whatsappLabel(sellerName)}
                  className={`${contactButton} bg-whatsapp`}
                >
                  <MessageCircle className="size-4" aria-hidden="true" />
                  {t.card.whatsapp}
                </a>
              </>
            ) : (
              <>
                {/* Not unlocked yet: both open the listing, where the number can be unlocked. */}
                <Link {...openLink} aria-label={t.card.callLabel(sellerName)} className={`${contactButton} bg-primary`}>
                  <Phone className="size-4" aria-hidden="true" />
                  {t.card.call}
                </Link>
                <Link {...openLink} aria-label={t.card.whatsappLabel(sellerName)} className={`${contactButton} bg-whatsapp`}>
                  <MessageCircle className="size-4" aria-hidden="true" />
                  {t.card.whatsapp}
                </Link>
              </>
            )}
          </div>
        )}
      </div>
      {!row && <span className="tilt-glare" aria-hidden="true" />}
    </article>
  )
}

export default CropCard
