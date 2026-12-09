import { updateAccount } from './account.js'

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

export const isSaved = (account, listingId) => Boolean(account?.saved?.includes(listingId))

export function toggleSaved(account, listingId) {
  const saved = account.saved ?? []
  return updateAccount({ saved: isSaved(account, listingId) ? saved.filter((id) => id !== listingId) : [listingId, ...saved] })
}
