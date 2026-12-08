import {
  BarChart3, Bell, CreditCard, FileText, Handshake, LayoutDashboard, LifeBuoy, Newspaper, ShieldCheck, ShoppingBasket, Sprout,
  Store, Tractor, Users, WalletCards,
} from 'lucide-react'

// The sidebar. Each group lists every screen of its module.
export const nav = [
  { label: 'Dashboard', icon: LayoutDashboard, to: '/admin' },
  { label: 'Users', icon: Users, base: '/admin/users', items: [['All Users', '/admin/users'], ['Add User', '/admin/users/new']] },
  {
    label: 'Farmers', icon: Tractor, base: '/admin/farmers',
    items: [['All Farmers', '/admin/farmers'], ['Advanced Search', '/admin/farmers?filters=1'], ['Add Farmer', '/admin/farmers/new']],
  },
  {
    label: 'Buyers', icon: Store, base: '/admin/buyers',
    items: [['All Buyers', '/admin/buyers'], ['Advanced Search', '/admin/buyers?filters=1'], ['Add Buyer', '/admin/buyers/new']],
  },
  {
    label: 'Crop Listings', icon: Sprout, base: '/admin/listings',
    items: [['All Listings', '/admin/listings'], ['Verification', '/admin/listings/verification'], ['Add Listing', '/admin/listings/new'], ['Analytics', '/admin/listings/analytics']],
  },
  {
    label: 'Buyer Requirements', icon: ShoppingBasket, base: '/admin/requirements',
    items: [['All Requirements', '/admin/requirements'], ['Add Requirement', '/admin/requirements/new'], ['Analytics', '/admin/requirements/analytics']],
  },
  {
    label: 'Connections', icon: Handshake, base: '/admin/connections',
    items: [['All Connections', '/admin/connections'], ['Requests', '/admin/connections/requests'], ['Create Connection', '/admin/connections/new'], ['Analytics', '/admin/connections/analytics']],
  },
  {
    label: 'Plans & Subscriptions', icon: WalletCards, base: ['/admin/plans', '/admin/subscriptions'],
    items: [['Manage Plans', '/admin/plans'], ['Subscriptions', '/admin/subscriptions'], ['Expiring', '/admin/subscriptions?tab=expiring'], ['Revenue', '/admin/subscriptions/revenue'], ['Analytics', '/admin/plans/analytics']],
  },
  {
    label: 'Transactions', icon: CreditCard, base: '/admin/transactions',
    items: [
      ['All Transactions', '/admin/transactions'], ['Payment Verification', '/admin/transactions/verification'], ['Failed & Pending', '/admin/transactions/failed'],
      ['Refunds', '/admin/transactions/refunds'], ['Settlements', '/admin/transactions/settlements'], ['Analytics', '/admin/transactions/analytics'],
    ],
  },
  {
    label: 'Analytics', icon: BarChart3, base: '/admin/analytics',
    items: [
      ['Overview', '/admin/analytics'], ['Users', '/admin/analytics/users'], ['Crops', '/admin/analytics/crops'], ['Requirements', '/admin/analytics/requirements'],
      ['Connections', '/admin/analytics/connections'], ['Revenue', '/admin/analytics/revenue'], ['Subscriptions', '/admin/analytics/subscriptions'], ['Performance', '/admin/analytics/performance'],
    ],
  },
  {
    label: 'Reports', icon: FileText, base: '/admin/reports',
    items: [
      ['Overview', '/admin/reports'], ['User Reports', '/admin/reports/users'], ['Crop Reports', '/admin/reports/crops'], ['Transaction Reports', '/admin/reports/transactions'],
      ['Revenue Reports', '/admin/reports/revenue'], ['Subscription Reports', '/admin/reports/subscriptions'], ['Connection Reports', '/admin/reports/connections'],
      ['Requirement Reports', '/admin/reports/requirements'], ['Custom Reports', '/admin/reports/custom'],
    ],
  },
  { label: 'Notifications', icon: Bell, to: '/admin/notifications', badge: 'notifications' },
  {
    label: 'Content Management', icon: Newspaper, base: '/admin/content',
    items: [
      ['Overview', '/admin/content'], ['Blogs', '/admin/content/blogs'], ['FAQs', '/admin/content/faqs'],
    ],
  },
  { label: 'Support', icon: LifeBuoy, to: '/admin/support', badge: 'tickets' },
  { label: 'Staff / Admin Users', icon: ShieldCheck, to: '/admin/staff' },
]
