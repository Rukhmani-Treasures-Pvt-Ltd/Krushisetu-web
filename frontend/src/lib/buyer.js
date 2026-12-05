import { updateAccount } from './account.js'
import { updateListing } from './cropListings.js'

// Contact packs from the design. Names are in t.buyer.plansPage.packs.
export const contactPacks = [
  { id: 'starter', contacts: 1, price: 100 },
  { id: 'standard', contacts: 20, price: 1599, popular: true },
  { id: 'premium', contacts: 30, price: 1999 },
]

export const pricePerContact = (pack) => Math.round(pack.price / pack.contacts)

// How many more farmer numbers the buyer can unlock.
export const contactCredits = (account) => account?.contactCredits ?? 0

export const findContact = (account, listingId) => account?.contacts?.find((contact) => contact.listingId === listingId) ?? null

// Adds a pack's contacts to the balance. No payment is taken yet: this is test mode
// until a payment gateway and backend exist. Returns the new balance, or null if it could not be saved.
export function buyPack(account, pack) {
  const total = contactCredits(account) + pack.contacts
  return updateAccount({ contactCredits: total }) ? total : null
}

// Spends one credit to reveal the farmer's number for a published listing.
// The number is copied onto the account, so it stays even if the listing is later removed.
export function unlockContact(account, listing) {
  if (findContact(account, listing.id)) return true
  if (contactCredits(account) < 1) return false
  const contact = {
    listingId: listing.id,
    phone: listing.ownerPhone,
    farmerName: listing.farmerName,
    crop: { category: listing.category, variety: listing.variety },
    unlockedAt: new Date().toISOString(),
  }
  return updateAccount({ contactCredits: contactCredits(account) - 1, contacts: [contact, ...(account.contacts ?? [])] })
}

export const isSaved = (account, listingId) => Boolean(account?.saved?.includes(listingId))

export function toggleSaved(account, listingId) {
  const saved = account.saved ?? []
  return updateAccount({ saved: isSaved(account, listingId) ? saved.filter((id) => id !== listingId) : [listingId, ...saved] })
}

// Counts one view per listing per page load when someone other than the owner opens it.
const viewed = new Set()
export function countView(listing, account) {
  if (!listing || viewed.has(listing.id) || listing.ownerPhone === account?.phone) return
  viewed.add(listing.id)
  updateListing({ ...listing, views: (listing.views ?? 0) + 1 })
}
