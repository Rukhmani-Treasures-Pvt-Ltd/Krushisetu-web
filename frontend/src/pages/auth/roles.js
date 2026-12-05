import { ShoppingBag, Wheat } from 'lucide-react'

export const roles = {
  buyer: {
    label: 'Buyer',
    icon: ShoppingBag,
    description: 'Buy crops, seeds, fertilizers directly from farmers',
    perks: ['Browse listings', 'Contact sellers', 'Compare prices', 'Save favorites'],
  },
  farmer: {
    label: 'Farmer',
    icon: Wheat,
    description: 'Sell your produce & earn carbon credits',
    perks: ['List your crops', 'Earn carbon credits', 'Get verified', 'Withdraw earnings'],
  },
}
