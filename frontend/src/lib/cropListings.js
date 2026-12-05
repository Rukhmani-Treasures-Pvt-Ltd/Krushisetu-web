import { useMemo, useSyncExternalStore } from 'react'
import { categories } from '../data/categories.js'
import { listings as sampleListings, sponsoredListings } from '../data/listings.js'
import { findCategory, findUnit, listingTitle } from '../data/sellOptions.js'
import { findAccount } from './account.js'

// Front-end only: farmers' listings live in this browser until a backend exists.
const KEY = 'krushisetu.listings'
const listeners = new Set()
let cache = { raw: undefined, value: [] }

function read() {
  const raw = localStorage.getItem(KEY)
  if (raw !== cache.raw) {
    let value = []
    try {
      value = JSON.parse(raw) ?? []
    } catch {
      value = []
    }
    cache = { raw, value }
  }
  return cache.value
}

function subscribe(listener) {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

function write(list) {
  localStorage.setItem(KEY, JSON.stringify(list))
  listeners.forEach((listener) => listener())
}

// Every published listing, newest first.
export function usePublishedListings() {
  return useSyncExternalStore(subscribe, read)
}

export function getListing(id) {
  return read().find((listing) => listing.id === id) ?? null
}

// Adds or replaces a listing. Returns false when the browser has no room left (photos are large).
export function saveListing(listing) {
  try {
    write([listing, ...read().filter(({ id }) => id !== listing.id)])
    return true
  } catch {
    return false
  }
}

// Replaces a listing where it is, keeping the list order. Returns false if it could not be saved.
export function updateListing(listing) {
  try {
    write(read().map((item) => (item.id === listing.id ? listing : item)))
    return true
  } catch {
    return false
  }
}

export function deleteListing(id) {
  write(read().filter((listing) => listing.id !== id))
}

// Every listing a buyer can open: farmers' published listings first, then the sample data.
export function useCardListings() {
  const published = usePublishedListings()
  return useMemo(() => {
    const cards = published.map(toCardListing)
    const all = [...cards, ...sampleListings]
    const lookup = new Map([...all, ...sponsoredListings].map((listing) => [listing.id, listing]))
    return { cards, all, find: (id) => lookup.get(id) ?? null }
  }, [published])
}

// Shapes a farmer's listing like the sample listings, so CropCard and Explore can show it.
export function toCardListing(listing) {
  const category = findCategory(listing.category)
  const unit = findUnit(listing.unit)
  const owner = findAccount(listing.ownerPhone)
  return {
    id: listing.id,
    name: listingTitle(listing),
    variety: categories.find(({ id }) => id === category?.group)?.label ?? category?.label,
    category: category?.group,
    image: listing.photos[0],
    grade: listing.grade,
    price: listing.price,
    unit: unit.label,
    unitId: unit.id,
    pricePerQuintal: listing.price * unit.perQuintal,
    quantity: listing.quantity,
    location: listing.location,
    delivery: listing.delivery !== 'pickup',
    seller: { name: owner?.name ?? 'Farmer', photo: owner?.photo, verified: false },
    // Same check as boostEnds() in boost.js (not imported, to avoid a circular import).
    boosted: Boolean(listing.boost) && Date.parse(listing.boost.until) > Date.now(),
    // The original listing, so the card can show its crop name in the reader's language.
    source: listing,
  }
}
