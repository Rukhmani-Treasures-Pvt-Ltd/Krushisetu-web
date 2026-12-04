import onion from '../assets/crops/onion.jpg'
import rice from '../assets/crops/rice.jpg'
import tomato from '../assets/crops/tomato.jpg'
import wheat from '../assets/crops/wheat.jpg'

// Sample data from the design. Replace with API data once the backend exists.
const basmatiRice = {
  id: 'rice',
  name: 'Premium Basmati Rice',
  variety: 'Basmati 1121',
  image: rice,
  grade: 'A',
  price: 3500,
  quantity: 150,
  location: 'Karnal',
  distance: 12,
  delivery: true,
  seller: { name: 'Ramesh Kumar', verified: true, rating: 4.8, deals: 156 },
}

const tomatoes = {
  id: 'tomato',
  name: 'Fresh Organic Tomatoes',
  variety: 'Hybrid',
  image: tomato,
  grade: 'A',
  price: 2200,
  quantity: 50,
  location: 'Nashik',
  distance: 8,
  delivery: false,
  seller: { name: 'Sunita Devi', verified: true, rating: 4.9, deals: 89 },
}

const onions = {
  id: 'onion',
  name: 'Fresh Onions',
  variety: 'Red Nashik',
  image: onion,
  grade: 'A',
  price: 1800,
  quantity: 200,
  location: 'Lasalgaon',
  distance: 15,
  delivery: true,
  seller: { name: 'Prakash Patil', verified: false, rating: 4.5, deals: 67 },
}

const wheatGrain = {
  id: 'wheat',
  name: 'Golden Wheat Grain',
  variety: 'Sharbati',
  image: wheat,
  grade: 'Premium',
  price: 2800,
  quantity: 500,
  location: 'Indore',
  distance: 25,
  delivery: true,
  seller: { name: 'Kishan Singh', verified: true, rating: 4.7, deals: 234 },
}

export const sponsoredListings = Array.from({ length: 6 }, (_, i) => ({ ...basmatiRice, id: `sponsored-${i}` }))
export const nearbyListings = [basmatiRice, tomatoes, onions]
export const verifiedListings = [basmatiRice, tomatoes, wheatGrain]


