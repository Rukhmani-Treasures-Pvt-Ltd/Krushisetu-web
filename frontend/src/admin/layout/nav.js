import {
  BarChart3, Bell, CreditCard, FileText, Handshake, LayoutDashboard, LifeBuoy, Newspaper, ShieldCheck, ShoppingBasket, Sprout,
  Store, Tractor, Users, WalletCards,
} from 'lucide-react'

// The sidebar. Each group lists every screen of its module.
// `sample`: still runs on the sample data in this browser, not the live database.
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
    label: 'Buyer Requirements', icon: ShoppingBasket, base: '/admin/requirements', sample: true,
    items: [['All Requirements', '/admin/requirements'], ['Add Requirement', '/admin/requirements/new'], ['Analytics', '/admin/requirements/analytics']],
  },
  {
    label: 'Analytics', icon: BarChart3, base: '/admin/analytics', sample: true,
    items: [
      ['Overview', '/admin/analytics'], ['Users', '/admin/analytics/users'], ['Crops', '/admin/analytics/crops'], ['Requirements', '/admin/analytics/requirements'],
      ['Connections', '/admin/analytics/connections'], ['Revenue', '/admin/analytics/revenue'], ['Subscriptions', '/admin/analytics/subscriptions'], ['Performance', '/admin/analytics/performance'],
    ],
  },
  {
    label: 'Reports', icon: FileText, base: '/admin/reports', sample: true,
    items: [
      ['Overview', '/admin/reports'], ['User Reports', '/admin/reports/users'], ['Crop Reports', '/admin/reports/crops'], ['Transaction Reports', '/admin/reports/transactions'],
      ['Revenue Reports', '/admin/reports/revenue'], ['Subscription Reports', '/admin/reports/subscriptions'], ['Connection Reports', '/admin/reports/connections'],
      ['Requirement Reports', '/admin/reports/requirements'], ['Custom Reports', '/admin/reports/custom'],
    ],
  },
  { label: 'Notifications', icon: Bell, to: '/admin/notifications', badge: 'notifications', sample: true },
  {
    label: 'Content Management', icon: Newspaper, base: '/admin/content', sample: true,
    items: [
      ['Overview', '/admin/content'], ['Blogs', '/admin/content/blogs'], ['FAQs', '/admin/content/faqs'],
    ],
  },
  { label: 'Support', icon: LifeBuoy, to: '/admin/support', badge: 'tickets', sample: true },
]

// Paths of the sections that still show sample data.
export const samplePaths = nav.filter((group) => group.sample).flatMap((group) => [group.base ?? group.to].flat())
