import { Truck, Warehouse, Repeat } from 'lucide-react'

// Categories a farmer picks from when selling. `group` is the Explore category the listing
// shows under. For `crop` categories the category is itself the crop, so the listing title
// becomes "<variety> <crop>" (e.g. "Raja Wheat"); for the rest the variety is the title.
export const sellCategories = [
  { id: 'rice', label: 'Rice', group: 'grains', crop: true, placeholder: 'e.g., Basmati 1121, Sona Masoori' },
  { id: 'wheat', label: 'Wheat', group: 'grains', crop: true, placeholder: 'e.g., Sharbati, Lokwan' },
  { id: 'maize', label: 'Maize', group: 'grains', crop: true, placeholder: 'e.g., Hybrid, Sweet Corn' },
  { id: 'vegetables', label: 'Vegetables', group: 'vegetables', placeholder: 'e.g., Nashik Red Onion, Hybrid Tomato' },
  { id: 'fruits', label: 'Fruits', group: 'fruits', placeholder: 'e.g., Alphonso Mango, Robusta Banana' },
  { id: 'pulses', label: 'Pulses', group: 'pulses', placeholder: 'e.g., Tur, Kabuli Chana' },
  { id: 'oilseeds', label: 'Oilseeds', group: 'oilseeds', placeholder: 'e.g., Soybean JS 9560, Groundnut' },
  { id: 'spices', label: 'Spices', group: 'spices', placeholder: 'e.g., Salem Turmeric, Guntur Chilli' },
  { id: 'cotton', label: 'Cotton', group: null, crop: true, placeholder: 'e.g., BT Cotton, DCH-32' },
  { id: 'sugarcane', label: 'Sugarcane', group: null, crop: true, placeholder: 'e.g., Co 86032' },
  { id: 'flowers', label: 'Flowers', group: 'flowers', placeholder: 'e.g., Marigold, Rose' },
  { id: 'others', label: 'Others', group: null, placeholder: 'e.g., Jaggery, Honey' },
]

export const grades = ['Premium', 'A', 'B', 'C']

// Units for the quantity and, chosen separately, for the price (e.g. 50 quintal at ₹30 per kg).
// Weight units: `perQuintal` = how many make one quintal. Count units: `pieces` = how many pieces each is.
export const units = [
  { id: 'quintal', label: 'Quintal', perQuintal: 1 },
  { id: 'kg', label: 'Kg', perQuintal: 100 },
  { id: 'ton', label: 'Ton', perQuintal: 0.1 },
  { id: 'piece', label: 'Piece', pieces: 1 },
  { id: 'dozen', label: 'Dozen', pieces: 12 },
]

// How many `to` units are in one `from` unit, or null when one is a weight and the other a count.
export function unitsIn(from, to) {
  const a = findUnit(from)
  const b = findUnit(to)
  if (a.perQuintal && b.perQuintal) return b.perQuintal / a.perQuintal
  if (a.pieces && b.pieces) return a.pieces / b.pieces
  return null
}

export const deliveryOptions = [
  { id: 'pickup', label: 'Pickup Only', text: 'Buyers collect from your location', icon: Warehouse },
  { id: 'delivery', label: 'Delivery Available', text: 'You deliver to the buyer', icon: Truck },
  { id: 'both', label: 'Pickup & Delivery', text: 'Buyers can choose either', icon: Repeat },
]

export const findCategory = (id) => sellCategories.find((category) => category.id === id)
export const findUnit = (id) => units.find((unit) => unit.id === id) ?? units[0]

// `cropLabel` is the crop's name in the reader's language (English by default).
export function listingTitle({ category, variety }, cropLabel) {
  const found = findCategory(category)
  const name = variety.trim()
  if (!found?.crop) return name
  const crop = cropLabel ?? found.label
  const lower = name.toLowerCase()
  if (lower.includes(found.label.toLowerCase()) || lower.includes(crop.toLowerCase())) return name
  return `${name} ${crop}`
}
