import { Apple, Carrot, Droplets, Flower2, Leaf, Milk, Package, Sprout, Tractor, Wheat } from 'lucide-react'

// Explore categories. Listing counts come from the server (useCategoryCounts).
export const categories = [
  { id: 'grains', label: 'Grains & Cereals', icon: Wheat, color: 'bg-amber-100 text-amber-700' },
  { id: 'vegetables', label: 'Vegetables', icon: Carrot, color: 'bg-orange-100 text-orange-700' },
  { id: 'fruits', label: 'Fruits', icon: Apple, color: 'bg-red-100 text-red-700' },
  { id: 'pulses', label: 'Pulses & Legumes', icon: Sprout, color: 'bg-green-100 text-green-700' },
  { id: 'oilseeds', label: 'Oilseeds', icon: Droplets, color: 'bg-yellow-100 text-yellow-700' },
  { id: 'spices', label: 'Spices', icon: Leaf, color: 'bg-emerald-100 text-emerald-700' },
  { id: 'flowers', label: 'Flowers', icon: Flower2, color: 'bg-pink-100 text-pink-700' },
  { id: 'dairy', label: 'Dairy & Livestock', icon: Milk, color: 'bg-blue-100 text-blue-700' },
  { id: 'equipment', label: 'Farm Equipment', icon: Tractor, color: 'bg-slate-100 text-slate-700' },
  { id: 'fertilizers', label: 'Fertilizers & Seeds', icon: Package, color: 'bg-teal-100 text-teal-700' },
]
