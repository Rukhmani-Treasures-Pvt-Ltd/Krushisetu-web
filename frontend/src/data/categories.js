import { Apple, Carrot, Droplets, Flower2, Leaf, Milk, Package, Sprout, Tractor, Wheat } from 'lucide-react'

// `count` is sample data from the design.
export const categories = [
  { id: 'grains', label: 'Grains & Cereals', count: 1245, icon: Wheat, color: 'bg-amber-100 text-amber-700' },
  { id: 'vegetables', label: 'Vegetables', count: 2890, icon: Carrot, color: 'bg-orange-100 text-orange-700' },
  { id: 'fruits', label: 'Fruits', count: 876, icon: Apple, color: 'bg-red-100 text-red-700' },
  { id: 'pulses', label: 'Pulses & Legumes', count: 567, icon: Sprout, color: 'bg-green-100 text-green-700' },
  { id: 'oilseeds', label: 'Oilseeds', count: 432, icon: Droplets, color: 'bg-yellow-100 text-yellow-700' },
  { id: 'spices', label: 'Spices', count: 654, icon: Leaf, color: 'bg-emerald-100 text-emerald-700' },
  { id: 'flowers', label: 'Flowers', count: 234, icon: Flower2, color: 'bg-pink-100 text-pink-700' },
  { id: 'dairy', label: 'Dairy & Livestock', count: 345, icon: Milk, color: 'bg-blue-100 text-blue-700' },
  { id: 'equipment', label: 'Farm Equipment', count: 189, icon: Tractor, color: 'bg-slate-100 text-slate-700' },
  { id: 'fertilizers', label: 'Fertilizers & Seeds', count: 567, icon: Package, color: 'bg-teal-100 text-teal-700' },
]
