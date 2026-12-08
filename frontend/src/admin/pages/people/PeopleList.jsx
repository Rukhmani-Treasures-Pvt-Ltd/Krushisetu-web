import { useMemo } from 'react'
import { BadgeCheck, Ban, Eye, MoreHorizontal, Pencil, ShieldCheck, Store, Tractor, Trash2, UserCheck, UserX, Users } from 'lucide-react'
import { bulkUsers, deleteUser, setUserStatus, verifyUser } from '../../lib/actions.js'
import { useDb } from '../../lib/db.js'
import { cropName, inRange, personLink, subscriptionStatus } from '../../lib/derive.js'
import { date, dateTime, fmt } from '../../lib/format.js'
import { crops, cropCategories, businessTypes, companyTypes, districtNames, districts, irrigationTypes, sources } from '../../lib/reference.js'
import { LinkButton } from '../../ui/basics.jsx'
import { Pill, StatusBadge } from '../../ui/Badge.jsx'
import { PersonCell } from '../../ui/cells.jsx'
import { ListPage } from '../../ui/ListPage.jsx'
import { Menu } from '../../ui/Overlay.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'

const statusOptions = [['active', 'Active'], ['pending', 'Pending'], ['inactive', 'Inactive'], ['blocked', 'Blocked']]
const talukaOptions = districtNames.flatMap((d) => Object.keys(districts[d]).map((t) => [t, `${t} (${d})`]))
const yesNo = [['yes', 'Verified'], ['no', 'Not verified']]

function rowMenu(user) {
  return (
    <Menu
      label={`Actions for ${user.name}`}
      trigger={<MoreHorizontal className="size-4" aria-hidden="true" />}
      items={[
        { label: 'View Details', icon: Eye, to: personLink(user) },
        { label: 'Edit', icon: Pencil, to: `${personLink(user)}/edit` },
        !user.verified && { label: 'Verify', icon: BadgeCheck, onClick: () => verifyUser(user) },
        user.status !== 'active' && { label: 'Activate', icon: UserCheck, onClick: () => setUserStatus(user, 'active') },
        user.status === 'active' && { label: 'Deactivate', icon: UserX, onClick: () => setUserStatus(user, 'inactive') },
        user.status !== 'blocked' && { label: 'Block', icon: Ban, onClick: () => setUserStatus(user, 'blocked'), danger: true },
        { divider: true },
        { label: 'Delete', icon: Trash2, onClick: () => deleteUser(user), danger: true },
      ]}
    />
  )
}

// One list for "All Users", "Farmers" and "Buyers"; `role` picks which.
export default function PeopleList({ role }) {
  const db = useDb()
  const plans = db.plans.map((p) => [p.id, p.name])
  const activeSub = useMemo(() => {
    const map = new Map()
    for (const s of db.subscriptions) if (['active', 'expiring'].includes(subscriptionStatus(s))) map.set(s.userId, s)
    return map
  }, [db.subscriptions])
  const all = role ? db.users.filter((u) => u.role === role) : db.users
  const rows = [...all].reverse() // newest first
  const count = (fn) => all.filter(fn).length
  const planName = (u) => db.plans.find((p) => p.id === u.planId)?.name.replace(' Plan', '') ?? 'Free'

  const common = {
    verified: { key: 'verified', label: 'Verification', options: yesNo, match: (u, v) => u.verified === (v === 'yes') },
    plan: { key: 'plan', label: 'Plan', options: plans, match: (u, v) => u.planId === v },
    subscription: { key: 'sub', label: 'Subscription', options: [['active', 'Has active plan'], ['none', 'No active plan']], match: (u, v) => activeSub.has(u.id) === (v === 'active') },
    source: { key: 'source', label: 'Registration Source', options: Object.entries(sources), match: (u, v) => u.source === v },
    lastLogin: { key: 'login', label: 'Last Login', options: [['today', 'Today'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['old', 'Over 30 days ago']], match: (u, v) => (v === 'old' ? !inRange(u.lastLogin, '30d') : inRange(u.lastLogin, v)) },
    taluka: { key: 'taluka', label: 'Taluka', options: talukaOptions, match: (u, v) => u.taluka === v },
    status: { key: 'status', label: 'Status', options: statusOptions, quick: true },
    district: { key: 'district', label: 'District', options: districtNames, quick: true },
  }
  const actionsColumn = { key: 'actions', label: 'Actions', render: rowMenu, csv: false }
  const joinedColumn = { key: 'joinedAt', label: 'Joined On', render: (u) => date(u.joinedAt), sort: (u) => u.joinedAt, csv: (u) => date(u.joinedAt) }
  const statusColumn = { key: 'status', label: 'Status', render: (u) => <StatusBadge status={u.status} />, sort: (u) => u.status }
  const bulkActions = [
    { label: 'Verify', icon: BadgeCheck, variant: 'primary', onClick: (ids) => bulkUsers(ids, (u) => ({ verified: true, status: u.status === 'pending' ? 'active' : u.status }), '{n} users verified') },
    { label: 'Mark Active', icon: UserCheck, onClick: (ids) => bulkUsers(ids, { status: 'active' }, '{n} users activated') },
    { label: 'Mark Inactive', icon: UserX, onClick: (ids) => bulkUsers(ids, { status: 'inactive' }, '{n} users deactivated') },
  ]

  if (role === 'farmer') {
    return (
      <ListPage
        title="Farmers"
        subtitle="View and manage all registered farmers on KrushiSetu."
        crumbs={[['Dashboard', '/admin'], ['Farmers']]}
        addTo="/admin/farmers/new"
        addLabel="Add Farmer"
        noun="farmers"
        exportName="farmers"
        rows={rows}
        dateField="joinedAt"
        stats={
          <StatGrid>
            <StatCard label="Total Farmers" value={fmt(all.length)} icon={Tractor} />
            <StatCard label="Active Farmers" value={fmt(count((u) => u.status === 'active'))} icon={UserCheck} />
            <StatCard label="Pending Verification" value={fmt(count((u) => !u.verified && u.status !== 'blocked'))} icon={ShieldCheck} tone="amber" to="/admin/farmers?verified=no" />
            <StatCard label="Inactive / Blocked" value={fmt(count((u) => u.status === 'inactive' || u.status === 'blocked'))} icon={Ban} tone="red" />
          </StatGrid>
        }
        searchPlaceholder="Search by name, mobile, ID, village…"
        searchText={(u) => `${u.name} ${u.phone} ${u.id} ${u.village} ${u.taluka} ${u.district}`}
        filters={[
          common.district,
          common.status,
          common.taluka,
          { key: 'crop', label: 'Crop', options: crops.map((c) => [c.id, c.name]), match: (u, v) => u.primaryCrop === v || u.otherCrops.includes(v) },
          { key: 'category', label: 'Crop Category', options: cropCategories, match: (u, v) => [u.primaryCrop, ...u.otherCrops].some((c) => crops.find((x) => x.id === c)?.category === v) },
          { key: 'land', label: 'Land Holding (Acres)', options: [['0-2', 'Up to 2 acres'], ['2-5', '2 – 5 acres'], ['5-10', '5 – 10 acres'], ['10-999', 'Above 10 acres']], match: (u, v) => {
              const [from, to] = v.split('-').map(Number)
              return u.landAcres > from && u.landAcres <= to
            },
          },
          { key: 'irrigation', label: 'Irrigation', options: irrigationTypes, match: (u, v) => u.irrigation === v },
          common.plan,
          common.verified,
          common.source,
          common.lastLogin,
        ]}
        bulkActions={bulkActions}
        columns={[
          { key: 'name', label: 'Farmer', render: (u) => <PersonCell user={u} />, sort: (u) => u.name, csv: (u) => u.name },
          { key: 'id', label: 'ID', render: (u) => <span className="font-mono text-xs">{u.id}</span>, sort: (u) => u.id },
          { key: 'phone', label: 'Mobile', render: (u) => u.phone },
          { key: 'district', label: 'District', render: (u) => u.district, sort: (u) => u.district },
          { key: 'crops', label: 'Crops', render: (u) => [u.primaryCrop, ...u.otherCrops].map(cropName).join(', '), csv: (u) => [u.primaryCrop, ...u.otherCrops].map(cropName).join(', ') },
          { key: 'land', label: 'Land', render: (u) => `${u.landAcres} acres`, sort: (u) => u.landAcres, align: 'right', csv: (u) => u.landAcres },
          { key: 'plan', label: 'Plan', render: (u) => <Pill tone={u.planId === 'free' ? 'gray' : 'green'}>{planName(u)}</Pill>, csv: planName },
          statusColumn,
          joinedColumn,
          actionsColumn,
        ]}
      />
    )
  }

  if (role === 'buyer') {
    return (
      <ListPage
        title="Buyers"
        subtitle="View and manage all registered buyers on KrushiSetu."
        crumbs={[['Dashboard', '/admin'], ['Buyers']]}
        addTo="/admin/buyers/new"
        addLabel="Add Buyer"
        noun="buyers"
        exportName="buyers"
        rows={rows}
        dateField="joinedAt"
        stats={
          <StatGrid>
            <StatCard label="Total Buyers" value={fmt(all.length)} icon={Store} tone="blue" />
            <StatCard label="Active Buyers" value={fmt(count((u) => u.status === 'active'))} icon={UserCheck} tone="green" />
            <StatCard label="Pending Verification" value={fmt(count((u) => !u.verified && u.status !== 'blocked'))} icon={ShieldCheck} tone="amber" to="/admin/buyers?verified=no" />
            <StatCard label="Blocked / Inactive" value={fmt(count((u) => u.status === 'inactive' || u.status === 'blocked'))} icon={Ban} tone="red" />
          </StatGrid>
        }
        searchPlaceholder="Search by name, mobile, company, GST…"
        searchText={(u) => `${u.name} ${u.phone} ${u.id} ${u.company} ${u.gst} ${u.district}`}
        filters={[
          common.district,
          common.status,
          common.taluka,
          { key: 'business', label: 'Business Type', options: businessTypes, match: (u, v) => u.businessType === v },
          { key: 'company', label: 'Company Type', options: companyTypes, match: (u, v) => u.companyType === v },
          { key: 'category', label: 'Buyer Category', options: ['Vegetables', 'Fruits', 'Cereals', 'Pulses', 'Oilseeds', 'Spices'], match: (u, v) => u.purchaseCategories.includes(v) },
          common.verified,
          common.plan,
          common.subscription,
          common.source,
        ]}
        bulkActions={bulkActions}
        columns={[
          { key: 'name', label: 'Buyer Name', render: (u) => <PersonCell user={u} />, sort: (u) => u.name, csv: (u) => u.name },
          { key: 'company', label: 'Company', render: (u) => u.company, sort: (u) => u.company },
          { key: 'phone', label: 'Mobile', render: (u) => u.phone },
          { key: 'district', label: 'District', render: (u) => u.district, sort: (u) => u.district },
          { key: 'business', label: 'Business Type', render: (u) => u.businessType, sort: (u) => u.businessType, csv: (u) => u.businessType },
          { key: 'plan', label: 'Plan', render: (u) => <Pill tone={u.planId === 'free' ? 'gray' : 'blue'}>{planName(u)}</Pill>, csv: planName },
          statusColumn,
          joinedColumn,
          actionsColumn,
        ]}
      />
    )
  }

  return (
    <ListPage
      title="Users"
      subtitle="View and manage all registered users on KrushiSetu platform."
      crumbs={[['Dashboard', '/admin'], ['Users']]}
      addTo="/admin/users/new"
      addLabel="Add User"
      actions={
        <LinkButton to="/admin/staff" variant="secondary" icon={ShieldCheck}>
          Admin Users
        </LinkButton>
      }
      noun="users"
      exportName="users"
      rows={rows}
      dateField="joinedAt"
      tabs={[
        { id: 'all', label: 'All Users' },
        { id: 'farmers', label: 'Farmers', match: (u) => u.role === 'farmer' },
        { id: 'buyers', label: 'Buyers', match: (u) => u.role === 'buyer' },
      ]}
      tabVariant="underline"
      stats={
        <StatGrid className="sm:grid-cols-2 lg:grid-cols-5">
          <StatCard label="Total Users" value={fmt(all.length)} icon={Users} />
          <StatCard label="Farmers" value={fmt(count((u) => u.role === 'farmer'))} icon={Tractor} to="/admin/farmers" />
          <StatCard label="Buyers" value={fmt(count((u) => u.role === 'buyer'))} icon={Store} tone="blue" to="/admin/buyers" />
          <StatCard label="Active Users" value={fmt(count((u) => u.status === 'active'))} icon={UserCheck} tone="teal" />
          <StatCard label="Inactive Users" value={fmt(count((u) => u.status !== 'active'))} icon={UserX} tone="red" />
        </StatGrid>
      }
      searchPlaceholder="Search users, mobile, name…"
      searchText={(u) => `${u.name} ${u.phone} ${u.id} ${u.email} ${u.company ?? ''}`}
      filters={[
        { key: 'type', label: 'User Type', options: [['farmer', 'Farmer'], ['buyer', 'Buyer']], quick: true, match: (u, v) => u.role === v },
        common.status,
        common.district,
        common.taluka,
        common.plan,
        common.subscription,
        common.source,
        common.lastLogin,
        common.verified,
      ]}
      bulkActions={bulkActions}
      columns={[
        { key: 'id', label: 'ID', render: (u) => <span className="font-mono text-xs">{u.id}</span>, sort: (u) => u.id },
        { key: 'name', label: 'Name', render: (u) => <PersonCell user={u} sub={u.email || u.village} />, sort: (u) => u.name, csv: (u) => u.name },
        { key: 'role', label: 'User Type', render: (u) => <Pill tone={u.role === 'farmer' ? 'green' : 'blue'}>{u.role === 'farmer' ? 'Farmer' : 'Buyer'}</Pill>, sort: (u) => u.role },
        { key: 'phone', label: 'Mobile', render: (u) => u.phone },
        { key: 'district', label: 'District', render: (u) => u.district, sort: (u) => u.district },
        statusColumn,
        { key: 'lastLogin', label: 'Last Login', render: (u) => dateTime(u.lastLogin), sort: (u) => u.lastLogin, csv: (u) => dateTime(u.lastLogin) },
        joinedColumn,
        actionsColumn,
      ]}
    />
  )
}
