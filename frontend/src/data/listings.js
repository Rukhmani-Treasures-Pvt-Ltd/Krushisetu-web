import chilli from '../assets/crops/chilli.jpg'
import cotton from '../assets/crops/cotton.jpg'
import mango from '../assets/crops/mango.jpg'
import onion from '../assets/crops/onion.jpg'
import potato from '../assets/crops/potato.jpg'
import rice from '../assets/crops/rice.jpg'
import soybean from '../assets/crops/soybean.jpg'
import tomato from '../assets/crops/tomato.jpg'
import turmeric from '../assets/crops/turmeric.jpg'
import wheat from '../assets/crops/wheat.jpg'
import bhavesh from '../assets/sellers/bhavesh-patel.png'
import dinesh from '../assets/sellers/dinesh-shah.png'
import ganesh from '../assets/sellers/ganesh-sawant.png'
import kishan from '../assets/sellers/kishan-singh.png'
import lakshmi from '../assets/sellers/lakshmi-reddy.png'
import mohan from '../assets/sellers/mohan-lal.png'
import prakash from '../assets/sellers/prakash-patil.png'
import rajendra from '../assets/sellers/rajendra-yadav.png'
import ramesh from '../assets/sellers/ramesh-kumar.png'
import sunita from '../assets/sellers/sunita-devi.png'
import vijay from '../assets/sellers/vijay-sharma.png'

// Sample data from the design. Replace with API data once the backend exists.
// `category` matches an id in categories.js.
export const listings = [
  {
    id: 'tomato', name: 'Fresh Organic Tomatoes', variety: 'Hybrid', category: 'vegetables', image: tomato,
    grade: 'A', price: 2200, quantity: 50, location: 'Nashik', distance: 8, delivery: false,
    seller: { name: 'Sunita Devi', photo: sunita, verified: true, rating: 4.9, deals: 89 },
  },
  {
    id: 'rice', name: 'Premium Basmati Rice', variety: 'Basmati 1121', category: 'grains', image: rice,
    grade: 'A', price: 3500, quantity: 150, location: 'Karnal', distance: 12, delivery: true,
    seller: { name: 'Ramesh Kumar', photo: ramesh, verified: true, rating: 4.8, deals: 156 },
  },
  {
    id: 'onion', name: 'Fresh Onions', variety: 'Red Nashik', category: 'vegetables', image: onion,
    grade: 'A', price: 1800, quantity: 200, location: 'Lasalgaon', distance: 15, delivery: true,
    seller: { name: 'Prakash Patil', photo: prakash, verified: false, rating: 4.5, deals: 67 },
  },
  {
    id: 'chilli', name: 'Green Chillies', variety: 'Jwala', category: 'vegetables', image: chilli,
    grade: 'A', price: 3200, quantity: 30, location: 'Guntur', distance: 18, delivery: true,
    seller: { name: 'Lakshmi Reddy', photo: lakshmi, verified: true, rating: 4.9, deals: 203 },
  },
  {
    id: 'wheat', name: 'Golden Wheat Grain', variety: 'Sharbati', category: 'grains', image: wheat,
    grade: 'Premium', price: 2800, quantity: 500, location: 'Indore', distance: 25, delivery: true,
    seller: { name: 'Kishan Singh', photo: kishan, verified: true, rating: 4.7, deals: 234 },
  },
  {
    id: 'mango', name: 'Mangoes (Alphonso)', variety: 'Alphonso', category: 'fruits', image: mango,
    grade: 'Premium', price: 12000, quantity: 20, location: 'Ratnagiri', distance: 28, delivery: true,
    seller: { name: 'Ganesh Sawant', photo: ganesh, verified: true, rating: 5, deals: 189 },
  },
  {
    id: 'potato', name: 'Organic Potatoes', variety: 'Kufri Jyoti', category: 'vegetables', image: potato,
    grade: 'B', price: 1500, quantity: 100, location: 'Agra', distance: 32, delivery: true,
    seller: { name: 'Mohan Lal', photo: mohan, verified: true, rating: 4.6, deals: 112 },
  },
  {
    id: 'turmeric', name: 'Turmeric (Organic)', variety: 'Salem', category: 'spices', image: turmeric,
    grade: 'Premium', price: 14000, quantity: 25, location: 'Erode', distance: 35, delivery: true,
    seller: { name: 'Murugan K', verified: true, rating: 4.8, deals: 98 },
  },
  {
    id: 'sugarcane', name: 'Sugarcane', variety: 'Co 0238',
    grade: 'A', price: 320, quantity: 1000, location: 'Muzaffarnagar', distance: 40, delivery: false,
    seller: { name: 'Rajendra Yadav', photo: rajendra, verified: false, rating: 4.3, deals: 45 },
  },
  {
    id: 'soybean', name: 'Soybean Seeds', variety: 'JS 9560', category: 'oilseeds', image: soybean,
    grade: 'Premium', price: 4500, quantity: 80, location: 'Dewas', distance: 45, delivery: false,
    seller: { name: 'Vijay Sharma', photo: vijay, verified: true, rating: 4.4, deals: 78 },
  },
  {
    id: 'cotton', name: 'Cotton Bales', variety: 'BT Cotton', image: cotton,
    grade: 'A', price: 6500, quantity: 250, location: 'Rajkot', distance: 55, delivery: true,
    seller: { name: 'Bhavesh Patel', photo: bhavesh, verified: true, rating: 4.8, deals: 312 },
  },
  {
    id: 'groundnut', name: 'Groundnut Seeds', variety: 'GG 20', category: 'oilseeds',
    grade: 'A', price: 5800, quantity: 60, location: 'Junagadh', distance: 62, delivery: true,
    seller: { name: 'Dinesh Shah', photo: dinesh, verified: true, rating: 4.7, deals: 134 },
  },
]

const pick = (...ids) => ids.map((id) => listings.find((listing) => listing.id === id))

export const sponsoredListings = Array.from({ length: 6 }, (_, i) => ({ ...pick('rice')[0], id: `sponsored-${i}` }))
export const nearbyListings = pick('rice', 'tomato', 'onion')
export const verifiedListings = pick('rice', 'tomato', 'wheat')
