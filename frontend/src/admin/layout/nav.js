import {
  BarChart3, Bell, CreditCard, FileText, Handshake, LayoutDashboard, LifeBuoy, Newspaper, SearchX, ShieldCheck, ShoppingBasket, Sprout,
  ReceiptIndianRupee, Store, Tractor, Users, WalletCards,
} from 'lucide-react'

// The sidebar. Each group lists every screen of its module.
export const nav = [
  { label: 'Dashboard', icon: LayoutDashboard, to: '/admin' },
  {
    label: 'Users', icon: Users, base: '/admin/users',
    items: [['All Users', '/admin/users'], ['Blocked', '/admin/users?status=blocked']],
  },
  {
    label: 'Farmers', icon: Tractor, base: '/admin/farmers',
    items: [['All Farmers', '/admin/farmers'], ['Advanced Search', '/admin/farmers?filters=1'], ['Blocked', '/admin/farmers?status=blocked']],
  },
  {
    label: 'Buyers', icon: Store, base: '/admin/buyers',
    items: [['All Buyers', '/admin/buyers'], ['Advanced Search', '/admin/buyers?filters=1'], ['Blocked', '/admin/buyers?status=blocked']],
  },
  {
    label: 'Crop Listings', icon: Sprout, base: '/admin/listings',
    items: [['All Listings', '/admin/listings'], ['Hidden', '/admin/listings?tab=inactive'], ['Rejected', '/admin/listings?tab=rejected'], ['Deleted by Farmer', '/admin/listings?tab=deleted']],
  },
  // Algorithm 8: searches no listing matched (crops buyers want that nobody is selling).
  { label: 'Searched, Not Listed', icon: SearchX, to: '/admin/search-gaps' },
  { label: 'Connections', icon: Handshake, to: '/admin/connections' },
  {
    label: 'Transactions', icon: CreditCard, base: '/admin/transactions',
    items: [
      ['All Transactions', '/admin/transactions'], ['Packs Bought', '/admin/transactions?tab=pack'], ['Numbers Unlocked', '/admin/transactions?tab=unlock'],
      ['Staff Changes', '/admin/transactions?tab=staff'], ['Refunds', '/admin/transactions?tab=refund'],
    ],
  },
  {
    label: 'Payments', icon: ReceiptIndianRupee, base: '/admin/payments',
    items: [
      ['All Payments', '/admin/payments'], ['Paid', '/admin/payments?tab=paid'], ['Failed', '/admin/payments?tab=failed'],
      ['Abandoned', '/admin/payments?tab=abandoned'], ['Refunded', '/admin/payments?tab=refunded'],
    ],
  },
  { label: 'Plans & Pricing', icon: WalletCards, to: '/admin/plans' },
  { label: 'Staff / Admin Users', icon: ShieldCheck, to: '/admin/staff' },
  {
    label: 'Buyer Requirements', icon: ShoppingBasket, base: '/admin/requirements',
    items: [['All Requirements', '/admin/requirements'], ['Open', '/admin/requirements?tab=open'], ['Hidden', '/admin/requirements?tab=hidden']],
  },
  {
    label: 'Analytics', icon: BarChart3, base: '/admin/analytics',
    items: [
      ['Overview', '/admin/analytics'], ['Users', '/admin/analytics/users'], ['Crops', '/admin/analytics/crops'], ['Requirements', '/admin/analytics/requirements'],
      ['Connections', '/admin/analytics/connections'], ['Revenue', '/admin/analytics/revenue'], ['Packs & Boosts', '/admin/analytics/plans'], ['Performance', '/admin/analytics/performance'],
    ],
  },
  {
    label: 'Reports', icon: FileText, base: '/admin/reports',
    items: [
      ['Overview', '/admin/reports'], ['User Reports', '/admin/reports/users'], ['Crop Reports', '/admin/reports/crops'], ['Requirement Reports', '/admin/reports/requirements'],
      ['Connection Reports', '/admin/reports/connections'], ['Credit History', '/admin/reports/credits'], ['Revenue Reports', '/admin/reports/revenue'],
      ['Boost Reports', '/admin/reports/boosts'], ['Custom Reports', '/admin/reports/custom'],
    ],
  },
  { label: 'Notifications', icon: Bell, to: '/admin/notifications', badge: 'notifications' },
  {
    label: 'Content Management', icon: Newspaper, base: '/admin/content',
    items: [['Overview', '/admin/content'], ['Blogs', '/admin/content/blogs'], ['FAQs', '/admin/content/faqs']],
  },
  { label: 'Support', icon: LifeBuoy, to: '/admin/support', badge: 'tickets' },
]
