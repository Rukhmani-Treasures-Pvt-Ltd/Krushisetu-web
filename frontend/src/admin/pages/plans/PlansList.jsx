import { Rocket, WalletCards } from 'lucide-react'
import { boostPlans } from '../../../lib/boost.js'
import { fmt, inr } from '../../lib/format.js'
import { useServer } from '../../lib/server.js'
import { Card, PageHeader } from '../../ui/basics.jsx'
import { Pill } from '../../ui/Badge.jsx'
import { DataTable } from '../../ui/DataTable.jsx'
import { LoadError, Loading, Notice } from '../../ui/Live.jsx'

const packNames = { starter: 'Starter', standard: 'Standard', premium: 'Premium' }
const boostNames = { quick: 'Quick Boost', day: 'Day Boost', weekend: 'Weekend Boost' }

// Contact packs (buyers) and boost plans (farmers), as set on the server. Read-only for now.
export default function PlansList() {
  const { data, status, error, reload } = useServer('/admin/plans/')

  return (
    <div>
      <PageHeader title="Plans & Pricing" subtitle="What buyers and farmers can buy on KrushiSetu." crumbs={[['Dashboard', '/admin'], ['Plans & Pricing']]} />
      {!data ? (
        <Card>{status === 'error' ? <LoadError error={error} onRetry={reload} /> : <Loading />}</Card>
      ) : (
        <>
          {data.testMode && (
            <Notice>
              <strong>Payments are in test mode:</strong> packs and boosts are free for everyone. Online payment comes with the payments module.
            </Notice>
          )}
          <Notice tone="blue">Prices are set in the backend settings (CONTACT_PACKS and BOOST_PLANS). Editing them here comes with the payments module.</Notice>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="Contact Packs" subtitle="Buyers spend one credit to unlock a farmer's number" bodyClass="">
              <DataTable
                noun="packs"
                caption="Contact packs"
                rows={data.packs}
                columns={[
                  {
                    key: 'name', label: 'Pack',
                    render: (p) => (
                      <span className="flex items-center gap-2 font-semibold text-gray-900">
                        <WalletCards className="size-4 text-green-700" aria-hidden="true" />
                        {packNames[p.id] ?? p.id}
                        {p.popular && <Pill tone="amber">Popular</Pill>}
                      </span>
                    ),
                  },
                  { key: 'contacts', label: 'Contacts', align: 'right', render: (p) => fmt(p.contacts) },
                  { key: 'price', label: 'Price', align: 'right', render: (p) => inr(p.price) },
                  { key: 'each', label: 'Per Contact', align: 'right', render: (p) => inr(p.price / p.contacts) },
                  { key: 'sold', label: 'Bought', align: 'right', render: (p) => fmt(p.sold) },
                ]}
              />
            </Card>
            <Card title="Boost Plans" subtitle="Farmers boost a listing to show it first" bodyClass="">
              <DataTable
                noun="plans"
                caption="Boost plans"
                rows={data.boosts}
                columns={[
                  {
                    key: 'name', label: 'Plan',
                    render: (b) => (
                      <span className="flex items-center gap-2 font-semibold text-gray-900">
                        <Rocket className="size-4 text-amber-600" aria-hidden="true" />
                        {boostNames[b.id] ?? b.id}
                      </span>
                    ),
                  },
                  { key: 'hours', label: 'Duration', align: 'right', render: (b) => `${b.hours} hours` },
                  { key: 'price', label: 'Price (website)', align: 'right', render: (b) => inr(boostPlans.find((p) => p.id === b.id)?.price) },
                  { key: 'listings', label: 'Listings Boosted', align: 'right', render: (b) => fmt(b.listings) },
                ]}
              />
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
