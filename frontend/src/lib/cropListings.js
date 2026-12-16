import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { categories } from '../data/categories.js'
import { findCategory, findUnit, listingTitle } from '../data/sellOptions.js'
import { useAccount } from './account.js'
import { api } from './api.js'
import { uploadName } from './images.js'


let state = {
  public: { viewer: undefined, status: 'idle', items: [] },
  mine: { owner: null, status: 'idle', items: [] },
  byId: {},
}
const listeners = new Set()

// Listings used to live only in this browser; that copy (with large photos) is no longer used.
localStorage.removeItem('krushisetu.listings')

function update(next) {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const getState = () => state

// The API sends numbers as ids and photos as {id, url}; pages use string ids (from URLs) and photo URLs.
export function fromApi(item) {
  return { ...item, id: String(item.id), photos: item.photos.map(({ url }) => url), photoItems: item.photos }
}

// ---------- loading ----------

// Enough for every listing while the marketplace is small; switch Explore to paged loading later.
export async function loadPublicListings(viewer = state.public.viewer ?? null) {
  if (state.public.status === 'loading' && state.public.viewer === viewer) return
  update({ public: { ...state.public, viewer, status: 'loading' } })
  try {
    const data = await api('/listings/?pageSize=100', { auth: viewer !== null })
    if (state.public.viewer === viewer) update({ public: { viewer, status: 'ready', items: data.results.map(fromApi) } })
  } catch {
    if (state.public.viewer === viewer) update({ public: { ...state.public, status: 'error' } })
  }
}

export async function loadMyListings(ownerId) {
  if (state.mine.status === 'loading' && state.mine.owner === ownerId) return
  update({ mine: { owner: ownerId, status: 'loading', items: state.mine.owner === ownerId ? state.mine.items : [] } })
  try {
    const items = (await api('/listings/mine/')).map(fromApi)
    if (state.mine.owner === ownerId) update({ mine: { owner: ownerId, status: 'ready', items } })
  } catch {
    if (state.mine.owner === ownerId) update({ mine: { ...state.mine, status: 'error' } })
  }
}

async function loadListing(id) {
  update({ byId: { ...state.byId, [id]: 'loading' } })
  let listing = null
  try {
    listing = fromApi(await api(`/listings/${id}/`))
  } catch {
    // Removed, hidden or never existed: shown as "not found".
  }
  update({ byId: { ...state.byId, [id]: listing } })
}

// ---------- hooks ----------

// Active listings as cards, newest first with boosted ones on top (the server's order).
export function usePublicListings() {
  const { public: current } = useSyncExternalStore(subscribe, getState)
  // Reloaded when someone logs in or out, so the farmer's name appears or disappears.
  const viewer = useAccount()?.id ?? null
  useEffect(() => {
    if (current.status === 'idle' || current.viewer !== viewer) loadPublicListings(viewer)
  }, [current.status, current.viewer, viewer])
  const cards = useMemo(() => current.items.map(toCardListing), [current.items])
  return { cards, status: current.status, reload: () => loadPublicListings(viewer) }
}

// The signed-in farmer's own listings (raw, not cards).
export function useMyListings(account) {
  const { mine } = useSyncExternalStore(subscribe, getState)
  const ownerId = account?.id ?? null
  const current = mine.owner === ownerId ? mine : { status: 'idle', items: [] }
  useEffect(() => {
    if (ownerId && (mine.owner !== ownerId || mine.status === 'idle')) loadMyListings(ownerId)
  }, [ownerId, mine.owner, mine.status])
  return { listings: current.items, status: current.status, reload: () => loadMyListings(ownerId) }
}

// Looks up listings by id (as cards), loading any that are not in the lists already.
// find(id) returns the card, null when it does not exist, or undefined while loading.
export function useListingsById(ids) {
  const current = useSyncExternalStore(subscribe, getState)
  const key = ids.join(',')
  const lookup = useMemo(() => {
    const map = new Map()
    for (const [id, item] of Object.entries(current.byId)) map.set(id, item)
    for (const item of [...current.mine.items, ...current.public.items]) map.set(item.id, item)
    return map
  }, [current])

  useEffect(() => {
    for (const id of key ? key.split(',') : []) {
      // Old ids from before the server (e.g. saved in this browser) are not numbers.
      if (!/^\d+$/.test(id)) {
        if (!(id in state.byId)) update({ byId: { ...state.byId, [id]: null } })
      } else if (!lookup.has(id)) loadListing(id)
    }
  }, [key, lookup])

  return useMemo(() => {
    const cards = new Map()
    for (const [id, item] of lookup) cards.set(id, item && item !== 'loading' ? toCardListing(item) : item)
    return (id) => {
      const card = cards.get(String(id))
      return card === 'loading' ? undefined : card
    }
  }, [lookup])
}

// How many active listings each Explore category has.
export function useCategoryCounts() {
  const { cards } = usePublicListings()
  return useMemo(() => {
    const counts = Object.fromEntries(categories.map(({ id }) => [id, 0]))
    for (const card of cards) if (card.category in counts) counts[card.category] += 1
    return counts
  }, [cards])
}

// ---------- changes ----------

function remember(listing) {
  const mine = state.mine.items
  const exists = mine.some(({ id }) => id === listing.id)
  update({
    mine: { ...state.mine, items: exists ? mine.map((item) => (item.id === listing.id ? listing : item)) : [listing, ...mine] },
    byId: { ...state.byId, [listing.id]: listing },
  })
  loadPublicListings()
}

// Publishes a new listing or saves changes to `original`. `draft.photos` items are either
// { id, url } (already on the server) or { blob, url } (new). Returns the listing; throws ApiError.
export async function publishListing(draft, original) {
  const form = new FormData()
  for (const key of ['category', 'variety', 'grade', 'quantity', 'unit', 'price', 'state', 'district', 'taluka', 'delivery', 'description']) {
    form.append(key, String(draft[key] ?? '').trim())
  }
  // What the price is for (chosen on the price step); by default the quantity unit.
  form.append('priceUnit', draft.priceUnit || draft.unit)
  form.append('negotiable', draft.negotiable ? 'true' : 'false')
  form.append('photoOrder', JSON.stringify(draft.photos.map((photo) => (photo.blob ? 'new' : String(photo.id)))))
  draft.photos.forEach((photo, i) => photo.blob && form.append('newPhotos', photo.blob, uploadName(photo.blob, `photo-${i + 1}`)))

  const saved = await api(original ? `/listings/${original.id}/` : '/listings/', { method: original ? 'PATCH' : 'POST', body: form })
  const listing = fromApi(saved)
  remember(listing)
  return listing
}

// Throws ApiError if it could not be deleted.
export async function deleteListing(id) {
  await api(`/listings/${id}/`, { method: 'DELETE' })
  update({
    mine: { ...state.mine, items: state.mine.items.filter((item) => item.id !== id) },
    public: { ...state.public, items: state.public.items.filter((item) => item.id !== id) },
    byId: { ...state.byId, [id]: null },
  })
}

// Buyers who got the farmer's number from this listing (name, area, date; never their phone).
// Only the farmer who owns the listing can ask. Throws ApiError.
export const loadListingBuyers = (id) => api(`/listings/${id}/buyers/`)

// Counts one view per listing per page load. The server ignores the owner and repeat visits.
// from = 'sponsored' when opened from a sponsored card (counted as a click on the boost).
const viewed = new Set()
export function countView(listing, from) {
  if (!listing || viewed.has(listing.id)) return
  viewed.add(listing.id)
  const body = from === 'sponsored' ? { from } : undefined
  api(`/listings/${listing.id}/view/`, { method: 'POST', body }).catch(() => {})
}

// Algorithm 4: the farmer's boost report ({ current, history, tips }). Throws ApiError.
export const fetchBoostReport = (id) => api(`/listings/${id}/boost-report/`)

// Smart Boost preview for the farmer's listing: place without/with a boost, bonus factors, tips. Throws ApiError.
export const fetchBoostPreview = (id) => api(`/listings/${id}/boost-preview/`)

// Similar active listings' prices: { count, low, high, average } per chosen unit, or null on failure.
export async function suggestPrice({ category, variety, unit }, excludeId) {
  const params = new URLSearchParams({ category, variety, unit })
  if (excludeId) params.set('exclude', excludeId)
  try {
    return await api(`/listings/price-hint/?${params}`)
  } catch {
    return null
  }
}

// ---------- display ----------

// Shapes a listing for CropCard, Explore and the listing pop-up.
export function toCardListing(listing) {
  const category = findCategory(listing.category)
  const unit = findUnit(listing.unit)
  const priceUnit = findUnit(listing.priceUnit ?? listing.unit)
  return {
    id: listing.id,
    name: listingTitle(listing),
    variety: categories.find(({ id }) => id === category?.group)?.label ?? category?.label,
    category: category?.group,
    image: listing.photos[0],
    grade: listing.grade,
    price: listing.price,
    unit: unit.label,
    // unitId: the quantity's unit; priceUnitId: what the price is for (they can differ: 50 quintal at ₹30/kg).
    unitId: unit.id,
    priceUnitId: priceUnit.id,
    pricePerQuintal: listing.pricePerQuintal,
    quantity: listing.quantity,
    location: listing.location,
    delivery: listing.delivery !== 'pickup',
    // No name for signed-out visitors (the server leaves it out).
    seller: { name: listing.seller?.name ?? null, verified: false },
    boosted: Boolean(listing.boost) && Date.parse(listing.boost.until) > Date.now(),
    // Smart Boost placed this card with its bonus (best match, Sponsored rows): show the Sponsored tag.
    sponsored: Boolean(listing.sponsored),
    // The original listing, so the card can show its crop name in the reader's language.
    source: listing,
  }
}
