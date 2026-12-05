import { updateListing } from './cropListings.js'

const HOUR = 60 * 60 * 1000

// Prices from the design. Names and descriptions are in t.boost.plans.
export const boostPlans = [
  { id: 'quick', hours: 15, price: 49 },
  { id: 'day', hours: 30, price: 89 },
  { id: 'weekend', hours: 72, price: 199 },
]

// When the listing's boost ends (a timestamp), or 0 if it is not boosted right now.
export function boostEnds(listing, now = Date.now()) {
  const until = listing.boost ? Date.parse(listing.boost.until) : 0
  return until > now ? until : 0
}

export const isBoosted = (listing) => boostEnds(listing) > 0

export const hoursLeft = (listing) => Math.ceil((boostEnds(listing) - Date.now()) / HOUR)

// Starts a boost, or adds the plan's hours to one that is still running.
// No payment is taken yet: this is test mode until a payment gateway is connected.
// Returns the new end time, or null if it could not be saved.
export function boostListing(listing, plan) {
  const start = Math.max(Date.now(), boostEnds(listing))
  const until = new Date(start + plan.hours * HOUR).toISOString()
  return updateListing({ ...listing, boost: { plan: plan.id, until } }) ? until : null
}
