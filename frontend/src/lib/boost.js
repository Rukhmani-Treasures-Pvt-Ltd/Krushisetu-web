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

// Farmers are reminded this long before a boost ends (BOOST_REMIND_HOURS on the server).
export const REMIND_HOURS = 2

// True when the boost is still running but ends within REMIND_HOURS.
export function endsSoon(listing, now = Date.now()) {
  const ends = boostEnds(listing, now)
  return ends > 0 && ends - now <= REMIND_HOURS * HOUR
}

// The farmer's boost that ended in the last 7 days ({ endedAt, views, unlocks }), or null.
export function recentlyEnded(listing, now = Date.now()) {
  const ended = listing.lastBoost ? Date.parse(listing.lastBoost.endedAt) : 0
  return ended && now - ended < 7 * 24 * HOUR ? listing.lastBoost : null
}

export const boostClock = (time, locale) => new Date(time).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })
export const boostDay = (time, locale) =>
  new Date(time).toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
