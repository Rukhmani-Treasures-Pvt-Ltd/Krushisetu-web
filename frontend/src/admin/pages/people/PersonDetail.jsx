import { useState } from 'react'
import { Ban, ClipboardList, Coins, Eye, Handshake, ShieldCheck, Sprout, WalletCards } from 'lucide-react'
import { Navigate, useParams } from 'react-router'
import { date, dateTime, fmt, inr } from '../../lib/format.js'
import {
  activityEvents, blockUser, categoryLabel, changeCredits, listingStatusLabels, requirementStatusLabels, roleLabel, sentence, unblockUser, unitLabel,
  userPath,
} from '../../lib/live.js'
import { problem, useServer } from '../../lib/server.js'
import { useAdmin } from '../../lib/session.js'
import { useParam } from '../../lib/useParam.js'
import { Avatar, Button, Card, Empty, InfoList, PageHeader } from '../../ui/basics.jsx'
import { Pill, StatusBadge } from '../../ui/Badge.jsx'
import { DataTable } from '../../ui/DataTable.jsx'
import { Field, Input, Select } from '../../ui/Form.jsx'
import { ListingCell, LoadError, Loading, Notice, RequirementCell, UnlockExpiry, UserCell } from '../../ui/Live.jsx'
import { Modal } from '../../ui/Overlay.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'
import { creditColumns } from '../../ui/creditColumns.jsx'
import { Tabs } from '../../ui/Tabs.jsx'
import { Timeline } from '../../ui/Timeline.jsx'

const languages = { en: 'English', hi: 'Hindi', mr: 'Marathi' }

function CreditsDialog({ user, onClose }) {
  const [direction, setDirection] = useState('add')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const count = Number(amount)
  const valid = Number.isInteger(count) && count >= 1 && count <= 1000 && note.trim().length >= 3

  async function save(event) {
    event.preventDefault()
    if (!valid) return
    setSaving(true)
    setError('')
    try {
      await changeCredits(user, direction === 'add' ? count : -count, note.trim())
      onClose()
    } catch (problemError) {
      setError(problem(problemError))
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Contact credits: ${user.name}`}
      size="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="credits-form" disabled={!valid || saving}>
            {saving ? 'Saving…' : direction === 'add' ? 'Add credits' : 'Remove credits'}
          </Button>
        </>
      }
    >
      <form id="credits-form" onSubmit={save} className="grid gap-4">
        <p className="text-sm text-gray-600">
          Current balance: <strong>{fmt(user.contactCredits)}</strong> credit{user.contactCredits === 1 ? '' : 's'}. The change and your note are kept in the credit history.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Change">
            {({ id }) => <Select id={id} options={[['add', 'Add credits'], ['remove', 'Remove credits']]} value={direction} onChange={(e) => setDirection(e.target.value)} />}
          </Field>
          <Field label="How many" required>
            {({ id }) => <Input id={id} type="number" min="1" max="1000" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />}
          </Field>
        </div>
        <Field label="Note" required hint="Why, e.g. “Refund for a wrong number”.">
          {({ id }) => <Input id={id} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}

const unlockColumns = (who) => [
  { key: 'person', label: who === 'buyer' ? 'Buyer' : 'Farmer', render: (u) => <UserCell user={u[who]} />, sort: (u) => u[who]?.name ?? '' },
  {
    key: 'crop', label: 'Crop',
    render: (u) => (u.listing ? <ListingCell listing={{ ...u.listing, category: u.category }} /> : `${u.variety} (${categoryLabel(u.category)})`),
  },
  { key: 'createdAt', label: 'Unlocked On', render: (u) => dateTime(u.createdAt), sort: (u) => u.createdAt },
  { key: 'expiresAt', label: 'Number Visible', render: (u) => <UnlockExpiry unlock={u} />, sort: (u) => u.expiresAt },
]

export default function PersonDetail({ role }) {
  const { id } = useParams()
  const valid = /^\d+$/.test(id)
  const admin = useAdmin()
  const [tab, setTab] = useParam('tab', 'overview')
  const [creditsOpen, setCreditsOpen] = useState(false)
  const { data, status, error, reload } = useServer(valid ? `/admin/users/${id}/` : null)
  const listTitle = role === 'buyer' ? 'Buyers' : role === 'farmer' ? 'Farmers' : 'All Users'
  const listPath = role ? `/admin/${role}s` : '/admin/users'

  if (!valid) return <Navigate to={listPath} replace />
  if (!data) {
    return (
      <div>
        <PageHeader title={listTitle} crumbs={[['Dashboard', '/admin'], [listTitle, listPath], ['Details']]} />
        <Card>{status === 'error' ? <LoadError error={error} onRetry={reload} /> : <Loading />}</Card>
      </div>
    )
  }

  const { user, listings, unlocksMade, unlocksReceived, credits, requirements = [], offers = [], activity } = data
  if (role && user.role !== role) return <Navigate to={userPath(user)} replace />
  const isFarmer = user.role === 'farmer'
  const blocked = user.status === 'blocked'
  const live = listings.filter((l) => l.status === 'active').length
  const bought = credits.filter((e) => e.reason === 'pack').reduce((sum, e) => sum + e.change, 0)

  const tabs = [
    { id: 'overview', label: 'Overview' },
    isFarmer ? { id: 'listings', label: 'Listings', count: listings.length } : { id: 'unlocks', label: 'Unlocked Farmers', count: unlocksMade.length },
    isFarmer ? { id: 'contacts', label: 'Buyers Who Called', count: unlocksReceived.length } : { id: 'credits', label: 'Credit History', count: credits.length },
    isFarmer ? { id: 'offers', label: 'Offers Sent', count: offers.length } : { id: 'requirements', label: 'Requirements', count: requirements.length },
    { id: 'activity', label: 'Staff Activity', count: activity.length },
  ]
  const current = tabs.some((t) => t.id === tab) ? tab : 'overview'

  return (
    <div>
      <PageHeader
        title={user.name}
        crumbs={[['Dashboard', '/admin'], [isFarmer ? 'Farmers' : 'Buyers', isFarmer ? '/admin/farmers' : '/admin/buyers'], [user.name]]}
        actions={
          admin.isSuperuser && (
            <>
              {!isFarmer && (
                <Button variant="secondary" icon={Coins} onClick={() => setCreditsOpen(true)}>
                  Adjust Credits
                </Button>
              )}
              {blocked ? (
                <Button variant="outline" icon={ShieldCheck} onClick={() => unblockUser(user)}>
                  Unblock
                </Button>
              ) : (
                <Button variant="danger-outline" icon={Ban} onClick={() => blockUser(user)}>
                  Block
                </Button>
              )}
            </>
          )
        }
      />

      {blocked && (
        <Notice tone="red">
          <strong>Blocked.</strong> {sentence(user.blockReason) || 'No reason given.'} They cannot log in.
        </Notice>
      )}

      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar name={user.name} photo={user.photo} size="size-16 text-lg" />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-lg font-bold text-gray-900">
              {user.name} <Pill tone={isFarmer ? 'green' : 'blue'}>{roleLabel(user.role)}</Pill> <StatusBadge status={user.status} />
            </p>
            <p className="text-sm text-gray-600">
              <a href={`tel:${user.phone}`} className="font-medium text-green-800 hover:underline">
                {user.phone}
              </a>
              {' · '}
              {[user.village, user.taluka, user.district, user.state].filter(Boolean).join(', ') || user.location || 'No location'}
            </p>
            <p className="text-xs text-gray-500">
              Joined {date(user.joinedAt)} · Last login {dateTime(user.lastLogin)} · ID {user.id}
            </p>
          </div>
        </div>
      </Card>

      <StatGrid>
        {isFarmer ? (
          <>
            <StatCard label="Live Listings" value={fmt(live)} icon={Sprout} />
            <StatCard label="All Listings" value={fmt(listings.filter((l) => l.status !== 'deleted').length)} icon={Sprout} tone="teal" />
            <StatCard label="Buyers Who Got the Number" value={fmt(unlocksReceived.length)} icon={Handshake} tone="violet" />
            <StatCard label="Listing Views" value={fmt(listings.reduce((sum, l) => sum + l.views, 0))} icon={Eye} tone="blue" />
          </>
        ) : (
          <>
            <StatCard label="Credit Balance" value={fmt(user.contactCredits)} icon={Coins} tone="amber" />
            <StatCard label="Farmers Unlocked" value={fmt(unlocksMade.length)} icon={Handshake} tone="violet" />
            <StatCard label="Credits Bought" value={fmt(bought)} icon={WalletCards} tone="blue" />
            <StatCard label="Packs Bought" value={fmt(credits.filter((e) => e.reason === 'pack').length)} icon={WalletCards} tone="teal" />
          </>
        )}
      </StatGrid>

      <Tabs className="mb-4" label="Sections" value={current} onChange={setTab} tabs={tabs} />

      {current === 'overview' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Profile">
            <InfoList
              items={[
                ['Mobile', user.phone],
                ['Role', roleLabel(user.role)],
                ['Village', user.village],
                ['Taluka', user.taluka],
                ['District', user.district],
                ['State', user.state],
                ['Address', user.location],
                ['Language', languages[user.language] ?? user.language],
                !isFarmer && ['Contact credits', fmt(user.contactCredits)],
                ['Joined', dateTime(user.joinedAt)],
                ['Last login', dateTime(user.lastLogin)],
              ]}
            />
          </Card>
          <Card title="Recent Staff Activity">
            <Timeline events={activityEvents(activity.slice(0, 5))} empty="No staff actions yet." />
          </Card>
        </div>
      )}

      {current === 'listings' && (
        <Card bodyClass="">
          <DataTable
            noun="listings"
            caption="Listings"
            rows={listings}
            empty={<Empty title="No listings yet" icon={Sprout} />}
            columns={[
              { key: 'listing', label: 'Listing', render: (l) => <ListingCell listing={l} />, sort: (l) => l.title },
              { key: 'qty', label: 'Quantity', align: 'right', render: (l) => `${fmt(l.quantity)} ${unitLabel(l.unit)}`, sort: (l) => l.quantity },
              { key: 'price', label: 'Price', align: 'right', render: (l) => `${inr(l.price)}/${unitLabel(l.priceUnit ?? l.unit)}`, sort: (l) => l.pricePerQuintal ?? l.pricePerPiece },
              { key: 'status', label: 'Status', render: (l) => <StatusBadge status={l.status} label={listingStatusLabels[l.status]} />, sort: (l) => l.status },
              { key: 'contacts', label: 'Contacts', align: 'right', render: (l) => fmt(l.contacts), sort: (l) => l.contacts },
              { key: 'views', label: 'Views', align: 'right', render: (l) => fmt(l.views), sort: (l) => l.views },
              { key: 'createdAt', label: 'Posted', render: (l) => date(l.createdAt), sort: (l) => l.createdAt },
            ]}
          />
        </Card>
      )}

      {(current === 'contacts' || current === 'unlocks') && (
        <Card bodyClass="">
          <DataTable
            noun="contacts"
            caption={current === 'contacts' ? 'Buyers who got the number' : 'Unlocked farmers'}
            rows={current === 'contacts' ? unlocksReceived : unlocksMade}
            empty={<Empty title="None yet" icon={Handshake} />}
            columns={unlockColumns(current === 'contacts' ? 'buyer' : 'farmer')}
          />
        </Card>
      )}

      {current === 'requirements' && (
        <Card bodyClass="">
          <DataTable
            noun="requirements"
            caption="Requirements"
            rows={requirements}
            empty={<Empty title="No requirements yet" icon={ClipboardList} />}
            columns={[
              { key: 'requirement', label: 'Requirement', render: (r) => <RequirementCell requirement={r} />, sort: (r) => r.title },
              { key: 'qty', label: 'Quantity', align: 'right', render: (r) => `${fmt(r.quantity)} ${unitLabel(r.unit)}`, sort: (r) => r.quantity },
              { key: 'neededBy', label: 'Needed By', render: (r) => date(r.neededBy), sort: (r) => r.neededBy },
              { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} label={requirementStatusLabels[r.status]} />, sort: (r) => r.status },
              { key: 'offers', label: 'Offers', align: 'right', render: (r) => fmt(r.offers), sort: (r) => r.offers },
              { key: 'contacts', label: 'Contacts', align: 'right', render: (r) => fmt(r.contacts), sort: (r) => r.contacts },
              { key: 'createdAt', label: 'Posted', render: (r) => date(r.createdAt), sort: (r) => r.createdAt },
            ]}
          />
        </Card>
      )}

      {current === 'offers' && (
        <Card bodyClass="">
          <DataTable
            noun="offers"
            caption="Offers sent"
            rows={offers}
            empty={<Empty title="No offers yet" icon={ClipboardList} />}
            columns={[
              { key: 'requirement', label: 'Requirement', render: (o) => (o.requirement ? <RequirementCell requirement={o.requirement} /> : '—'), sort: (o) => o.requirement?.title ?? '' },
              { key: 'price', label: 'Price', align: 'right', render: (o) => `${inr(o.price)}/${unitLabel(o.requirement?.unit)}`, sort: (o) => o.price },
              { key: 'qty', label: 'Quantity', align: 'right', render: (o) => `${fmt(o.quantity)} ${unitLabel(o.requirement?.unit)}`, sort: (o) => o.quantity },
              { key: 'status', label: 'Status', render: (o) => <StatusBadge status={o.status} label={o.status === 'active' ? 'Active' : 'Withdrawn'} />, sort: (o) => o.status },
              { key: 'updatedAt', label: 'Last Changed', render: (o) => date(o.updatedAt), sort: (o) => o.updatedAt },
            ]}
          />
        </Card>
      )}

      {current === 'credits' && (
        <Card bodyClass="">
          <DataTable noun="entries" caption="Credit history" rows={credits} empty={<Empty title="No credit history yet" icon={Coins} />} columns={creditColumns} />
        </Card>
      )}

      {current === 'activity' && (
        <Card>
          <Timeline events={activityEvents(activity)} empty="No staff actions yet." />
        </Card>
      )}

      {creditsOpen && <CreditsDialog user={user} onClose={() => setCreditsOpen(false)} />}
    </div>
  )
}
