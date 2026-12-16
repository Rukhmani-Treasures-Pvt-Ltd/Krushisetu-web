import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { updateAccount } from './account.js'
import { api } from './api.js'
import { fromApi, toCardListing } from './cropListings.js'

// Buyer data from the Django API (/api/buyer/): contact packs, unlocked farmer numbers and
// saved listings. The credit balance is on the account (account.contactCredits).
// `owner` is the account the contacts and saved lists belong to; they reset when it changes.
const idle = {
  contacts: { status: 'idle', items: [] },
  saved: { status: 'idle', ids: [], listings: [] },
}
let state = { owner: null, ...idle, packs: { status: 'idle', items: [], testMode: false } }
const listeners = new Set()

function update(next) {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const getState = () => state

function forOwner(ownerId) {
  if (state.owner !== ownerId) update({ owner: ownerId, ...idle })
}

const slice = (name, ownerId) => (ownerId && state.owner === ownerId ? state[name] : idle[name])

// ---------- packs ----------

export const pricePerContact = (pack) => Math.round(pack.price / pack.contacts)

async function loadPacks() {
  if (state.packs.status === 'loading') return
  update({ packs: { ...state.packs, status: 'loading' } })
  try {
    const { packs, testMode } = await api('/buyer/packs/', { auth: false })
    update({ packs: { status: 'ready', items: packs, testMode } })
  } catch {
    update({ packs: { ...state.packs, status: 'error' } })
  }
}

export function usePacks() {
  const { packs } = useSyncExternalStore(subscribe, getState)
  useEffect(() => {
    if (packs.status === 'idle') loadPacks()
  }, [packs.status])
  return { ...packs, reload: loadPacks }
}

// Adds a pack's credits. Test mode: no payment is taken until a payment gateway is connected.
// Returns { credits, added }; throws ApiError (e.g. 'test_mode_off').
export async function buyPack(packId) {
  const result = await api(`/buyer/packs/${packId}/buy/`, { method: 'POST' })
  updateAccount({ contactCredits: result.credits })
  return result
}

// ---------- contacts ----------

// How many more farmer numbers the buyer can unlock.
export const contactCredits = (account) => account?.contactCredits ?? 0

async function loadContacts(ownerId) {
  forOwner(ownerId)
  // Every crop card asks at once; one request is enough.
  if (state.contacts.status === 'loading') return
  update({ contacts: { ...state.contacts, status: 'loading' } })
  try {
    const items = await api('/buyer/contacts/')
    if (state.owner === ownerId) update({ contacts: { status: 'ready', items } })
  } catch {
    if (state.owner === ownerId) update({ contacts: { ...state.contacts, status: 'error' } })
  }
}

// The signed-in buyer's unlocked numbers (empty for everyone else).
export function useContacts(account) {
  useSyncExternalStore(subscribe, getState)
  const ownerId = account?.role === 'buyer' ? account.id : null
  const contacts = slice('contacts', ownerId)
  useEffect(() => {
    if (ownerId && contacts.status === 'idle') loadContacts(ownerId)
  }, [ownerId, contacts.status])
  return { contacts: contacts.items, status: contacts.status, reload: () => loadContacts(ownerId) }
}

// An unlocked number stays with the buyer for 15 days (CONTACT_VISIBLE_DAYS on the server),
// then it is hidden and unlocking it again costs another credit.
export const isVisible = (contact, now = Date.now()) => new Date(contact.expiresAt).getTime() > now
export const visibleContacts = (contacts) => contacts.filter((contact) => isVisible(contact))
export const daysLeft = (contact) => Math.max(1, Math.ceil((new Date(contact.expiresAt).getTime() - Date.now()) / 86400000))

// An unlock covers one listing only, while it is visible: the same farmer's other crops stay locked
// (name and number), and each needs its own Get Phone Number.
// Listing ids are strings on the website (fromApi) and numbers in contacts, so compare as text.
export const findContact = (contacts, listing) => {
  const id = String(listing.source?.id ?? listing.id)
  return contacts.find((contact) => contact.listingId != null && String(contact.listingId) === id && isVisible(contact)) ?? null
}

// Spends 1 credit (unless this farmer's number is still visible) and returns the contact. Throws ApiError ('no_credits').
export async function unlockContact(listing) {
  return rememberUnlock(await api(`/listings/${listing.id}/unlock/`, { method: 'POST' }))
}

// After any unlock ({contact, credits} from the API): update the balance and the contacts list.
export function rememberUnlock({ contact, credits }) {
  updateAccount({ contactCredits: credits })
  // An expired unlock of the same listing (or the same offer) is replaced by the new one.
  const sameThing = (other) =>
    other.farmerId === contact.farmerId &&
    ((contact.listingId != null && other.listingId === contact.listingId) || (contact.requirementId != null && other.requirementId === contact.requirementId))
  const others = state.contacts.items.filter((other) => other.id !== contact.id && !sameThing(other))
  update({ contacts: { ...state.contacts, items: [contact, ...others] } })
  return contact
}

// The farmer's name, or null while it is private. The server sends it to the owner, staff and a buyer
// who has the number; right after unlocking, the buyer's new contact carries it before any reload.
export const sellerName = (listing, contact) => listing.seller?.name ?? contact?.farmerName ?? null

// Why the name is hidden: guests can log in, buyers get it with the number, farmers never see it.
export const hiddenNameHint = (card, account) => (!account ? card.nameHidden : account.role === 'buyer' ? card.nameAfterContact : card.namePrivate)

// The buyer's visible contact for a farmer's offer on a requirement: unlocked from this offer, or
// from the crop listing the offer is for. Unlocks of the farmer's other listings do not count.
export const contactForOffer = (contacts, requirementId, offer) =>
  contacts.find(
    (contact) =>
      contact.farmerId === offer.farmer.id &&
      isVisible(contact) &&
      (String(contact.requirementId) === String(requirementId) || (offer.listing != null && String(contact.listingId) === String(offer.listing.id))),
  ) ?? null

// ---------- saved listings ----------

export async function loadSaved(ownerId) {
  forOwner(ownerId)
  if (state.saved.status === 'loading') return
  update({ saved: { ...state.saved, status: 'loading' } })
  try {
    const { ids, listings } = await api('/buyer/saved/')
    if (state.owner === ownerId) update({ saved: { status: 'ready', ids: ids.map(String), listings: listings.map(fromApi) } })
  } catch {
    if (state.owner === ownerId) update({ saved: { ...state.saved, status: 'error' } })
  }
}

// Saved listing ids (for the hearts) and the saved listings still available (as cards).
export function useSaved(account) {
  useSyncExternalStore(subscribe, getState)
  const ownerId = account?.id ?? null
  const saved = slice('saved', ownerId)
  useEffect(() => {
    if (ownerId && saved.status === 'idle') loadSaved(ownerId)
  }, [ownerId, saved.status])
  const ids = useMemo(() => new Set(saved.ids), [saved.ids])
  const cards = useMemo(() => saved.listings.map(toCardListing), [saved.listings])
  return { ids, cards, status: saved.status }
}

// Saves or unsaves straight away, and undoes it if the server says no.
export async function toggleSaved(listing) {
  const before = state.saved
  const saving = !before.ids.includes(listing.id)
  update({
    saved: {
      ...before,
      ids: saving ? [listing.id, ...before.ids] : before.ids.filter((id) => id !== listing.id),
      listings: saving ? [listing.source, ...before.listings] : before.listings.filter(({ id }) => id !== listing.id),
    },
  })
  try {
    await api(`/buyer/saved/${listing.id}/`, { method: saving ? 'PUT' : 'DELETE' })
  } catch {
    update({ saved: before })
  }
}
