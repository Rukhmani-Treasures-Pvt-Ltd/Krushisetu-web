import { ArrowLeft, MessageCircle, Phone, PhoneOff, Plus } from 'lucide-react'
import { Link } from 'react-router'
import { useListingLink } from '../../lib/listingLink.js'
import { listingTitle } from '../../data/sellOptions.js'
import { contactCredits, daysLeft, useContacts, visibleContacts } from '../../lib/buyer.js'
import { useListingsById } from '../../lib/cropListings.js'
import { useT } from '../../lib/i18n.js'
import { formatPhone } from '../../lib/phone.js'

// Farmer numbers the buyer has unlocked in the last 15 days. Numbers stay here even if the
// listing is removed; after 15 days they disappear (the server stops sending them).
function ContactsPage({ account }) {
  const t = useT()
  const text = t.buyer.contactsPage
  const open = useListingLink()
  const all = useContacts(account)
  const { status, reload } = all
  const contacts = visibleContacts(all.contacts)
  const find = useListingsById(contacts.filter(({ listingId }) => listingId).map(({ listingId }) => String(listingId)))
  const credits = contactCredits(account)

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8faf8]">
      <div className="mx-auto max-w-3xl px-4 py-8 md:py-10">
        <Link to="/" className="group inline-flex items-center gap-2 text-sm text-muted transition hover:text-foreground">
          <ArrowLeft className="size-4 transition group-hover:-translate-x-1" aria-hidden="true" />
          {t.nav.home}
        </Link>
        <div className="mt-4 mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">{t.buyer.myContacts}</h1>
            <p className="mt-1 text-muted">{text.count(contacts.length)}</p>
            <p className="mt-1 max-w-md text-sm text-muted">{text.note}</p>
          </div>
          <Link
            to="/plans"
            className="flex items-center gap-2 rounded-full bg-primary-soft py-2 pr-2 pl-4 text-sm font-medium text-primary transition hover:bg-primary-soft/70"
          >
            {text.credits(credits)}
            <span className="flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-white">
              <Plus className="size-3.5" aria-hidden="true" />
              {text.buyMore}
            </span>
          </Link>
        </div>

        {contacts.length === 0 && status !== 'ready' ? (
          <div role="status" className="rounded-[32px] bg-white px-6 py-14 text-center text-muted shadow-sm ring-1 ring-card-line">
            <p>{status === 'error' ? text.loadError : text.loading}</p>
            {status === 'error' && (
              <button type="button" onClick={reload} className="mt-4 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white">
                {t.listing.retry}
              </button>
            )}
          </div>
        ) : contacts.length === 0 ? (
          <div className="animate-fade-up rounded-[32px] bg-white px-6 py-14 text-center shadow-sm ring-1 ring-card-line">
            <PhoneOff className="mx-auto size-12 text-muted" strokeWidth={1.5} aria-hidden="true" />
            <p className="mt-4 text-xl font-medium text-foreground">{text.empty}</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{text.emptyText}</p>
            <Link
              to="/explore"
              className="shine mt-8 inline-flex h-12 items-center rounded-full bg-primary px-7 font-medium text-white shadow-lg shadow-primary/20 transition hover:bg-primary/90"
            >
              {t.buyer.profile.exploreCrops}
            </Link>
          </div>
        ) : (
          <ul className="stagger space-y-4">
            {contacts.map((contact) => {
              const listing = contact.listingId ? find(contact.listingId) : null
              const title = listingTitle(contact.crop, t.categories[contact.crop.category])
              const digits = contact.phone.replace(/\D/g, '')
              return (
                <li key={contact.id} className="flex flex-wrap items-center gap-4 rounded-[28px] bg-white p-4 shadow-sm ring-1 ring-card-line sm:p-5">
                  {listing?.image ? (
                    <img src={listing.image} alt="" className="size-16 shrink-0 rounded-2xl object-cover" />
                  ) : (
                    <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-primary-soft text-xl font-bold text-primary" aria-hidden="true">
                      {contact.farmerName[0]}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-foreground">{contact.farmerName}</p>
                    <p className="text-lg font-bold tracking-wide text-primary-dark">+91 {formatPhone(contact.phone)}</p>
                    <p className="truncate text-sm text-muted">
                      {listing ? (
                        <Link {...open(contact.listingId)} className="font-medium text-foreground underline-offset-2 hover:underline">
                          {title}
                        </Link>
                      ) : (
                        <>
                          {title}
                          {listing === null && ` · ${text.removed}`}
                        </>
                      )}
                      {' · '}
                      {text.unlocked(new Date(contact.unlockedAt).toLocaleDateString(t.locale, { day: 'numeric', month: 'short' }))}
                    </p>
                    <p className="text-xs font-medium text-amber-700">
                      {text.until(new Date(contact.expiresAt).toLocaleDateString(t.locale, { day: 'numeric', month: 'short' }), daysLeft(contact))}
                    </p>
                  </div>
                  <div className="flex w-full gap-2 sm:w-auto">
                    <a
                      href={`tel:${contact.phone}`}
                      className="flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-white transition hover:bg-primary/90 sm:flex-none"
                    >
                      <Phone className="size-4" aria-hidden="true" />
                      {t.buyer.dialog.call}
                    </a>
                    <a
                      href={`https://wa.me/${digits}?text=${encodeURIComponent(t.buyer.dialog.whatsappText(title))}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-whatsapp px-4 text-sm font-semibold text-white transition hover:opacity-90 sm:flex-none"
                    >
                      <MessageCircle className="size-4" aria-hidden="true" />
                      {t.buyer.dialog.whatsapp}
                    </a>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </main>
  )
}

export default ContactsPage
