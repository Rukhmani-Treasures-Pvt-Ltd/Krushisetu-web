import { listings } from '../data/listings.js'
import { findCategory, findUnit } from '../data/sellOptions.js'
import { toCardListing } from './cropListings.js'

// Words that say nothing about which crop it is.
const generic = new Set(['fresh', 'organic', 'hybrid', 'premium', 'grade', 'red', 'green', 'golden', 'seed', 'local', 'desi', 'new', 'best'])
const stem = (word) => word.replace(/(es|s)$/, '')
const words = (text = '') => (text.toLowerCase().match(/[a-z]{3,}/g) ?? []).map(stem)

// Compares with similar listings on Krushisetu (sample listings plus farmers' own).
// Returns null when there is nothing to go on, else { count, low, high, average } per chosen unit.
// TODO: switch to live mandi rates (e.g. Agmarknet) once there is a backend.
export function suggestPrice({ category, variety, unit }, published, excludeId) {
  const found = findCategory(category)
  if (!found) return null
  const keys = found.crop ? words(found.label) : words(variety).filter((word) => !generic.has(word))
  if (!keys.length) return null

  const pool = [
    ...listings.map((listing) => ({ ...listing, pricePerQuintal: listing.price })),
    ...published.filter(({ id }) => id !== excludeId).map(toCardListing),
  ]
  const matches = pool.filter((listing) => {
    if (found.group && listing.category && listing.category !== found.group) return false
    const text = words(`${listing.name} ${listing.variety}`)
    return keys.some((key) => text.includes(key))
  })
  if (!matches.length) return { count: 0 }

  const perUnit = matches.map((listing) => listing.pricePerQuintal / findUnit(unit).perQuintal)
  return {
    count: matches.length,
    low: Math.round(Math.min(...perUnit)),
    high: Math.round(Math.max(...perUnit)),
    average: Math.round(perUnit.reduce((sum, price) => sum + price, 0) / perUnit.length),
  }
}
