import {
  BarChart3, Bell, CreditCard, FileText, Handshake, LayoutDashboard, LifeBuoy, Newspaper, SearchX, ShieldCheck, ShoppingBasket, Sprout,
  Store, Tractor, Users, WalletCards,
} from 'lucide-react'

// The sidebar. Each group lists every screen of its module.
// `local`: not connected to the server yet (empty local store in this browser, see lib/db.js).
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
      ['Staff Changes', '/admin/transactions?tab=staff'],
    ],
  },
  { label: 'Plans & Pricing', icon: WalletCards, to: '/admin/plans' },
  { label: 'Staff / Admin Users', icon: ShieldCheck, to: '/admin/staff' },
  {
    label: 'Buyer Requirements', icon: ShoppingBasket, base: '/admin/requirements',
    items: [['All Requirements', '/admin/requirements'], ['Open', '/admin/requirements?tab=open'], ['Hidden', '/admin/requirements?tab=hidden']],
  },
  {
    label: 'Analytics', icon: BarChart3, base: '/admin/analytics', local: true,
    items: [
      ['Overview', '/admin/analytics'], ['Users', '/admin/analytics/users'], ['Crops', '/admin/analytics/crops'], ['Requirements', '/admin/analytics/requirements'],
      ['Connections', '/admin/analytics/connections'], ['Revenue', '/admin/analytics/revenue'], ['Subscriptions', '/admin/analytics/subscriptions'], ['Performance', '/admin/analytics/performance'],
    ],
  },
  {
    label: 'Reports', icon: FileText, base: '/admin/reports', local: true,
    items: [
      ['Overview', '/admin/reports'], ['User Reports', '/admin/reports/users'], ['Crop Reports', '/admin/reports/crops'], ['Transaction Reports', '/admin/reports/transactions'],
      ['Revenue Reports', '/admin/reports/revenue'], ['Subscription Reports', '/admin/reports/subscriptions'], ['Connection Reports', '/admin/reports/connections'],
      ['Requirement Reports', '/admin/reports/requirements'], ['Custom Reports', '/admin/reports/custom'],
    ],
  },
  { label: 'Notifications', icon: Bell, to: '/admin/notifications', badge: 'notifications', local: true },
  {
    label: 'Content Management', icon: Newspaper, base: '/admin/content', local: true,
    items: [['Overview', '/admin/content'], ['Blogs', '/admin/content/blogs'], ['FAQs', '/admin/content/faqs']],
  },
  { label: 'Support', icon: LifeBuoy, to: '/admin/support', badge: 'tickets', local: true },
]

// Paths of the sections that are not connected to the server yet.
export const localPaths = nav.filter((group) => group.local).flatMap((group) => [group.base ?? group.to].flat())
