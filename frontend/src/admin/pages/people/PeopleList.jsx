import { Ban, Eye, MoreHorizontal, ShieldCheck, Store, Tractor, UserPlus, Users } from 'lucide-react'
import { inRange } from '../../lib/derive.js'
import { date, dateTime, fmt } from '../../lib/format.js'
import { blockUser, roleLabel, unblockUser, userPath } from '../../lib/live.js'
import { useRows } from '../../lib/server.js'
import { useAdmin } from '../../lib/session.js'
import { StatusBadge } from '../../ui/Badge.jsx'
import { MoreNote, UserCell } from '../../ui/Live.jsx'
import { tableEmpty } from '../../ui/tableEmpty.jsx'
import { ListPage } from '../../ui/ListPage.jsx'
import { Menu } from '../../ui/Overlay.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'

const titles = { farmer: 'Farmers', buyer: 'Buyers' }
const place = (u) => [u.district, u.state].filter(Boolean).join(', ')

// All farmers and buyers (/admin/users), or one role (/admin/farmers, /admin/buyers).
export default function PeopleList({ role }) {
  const admin = useAdmin()
  const result = useRows(`/admin/users/${role ? `?role=${role}` : ''}`)
  const { rows } = result
  const title = titles[role] ?? 'All Users'
  const noun = role ? `${role}s` : 'users'
  const blocked = rows.filter((u) => u.status === 'blocked').length

  const menu = (user) => (
    <Menu
      label={`Actions for ${user.name}`}
      trigger={<MoreHorizontal className="size-4" aria-hidden="true" />}
      items={[
        { label: 'View Details', icon: Eye, to: userPath(user) },
        admin.isSuperuser && { divider: true },
        admin.isSuperuser &&
          (user.status === 'blocked'
            ? { label: 'Unblock', icon: ShieldCheck, onClick: () => unblockUser(user) }
            : { label: 'Block', icon: Ban, danger: true, onClick: () => blockUser(user) }),
      ]}
    />
  )

  const columns = [
    { key: 'name', label: 'Name', render: (u) => <UserCell user={u} />, sort: (u) => u.name.toLowerCase() },
    !role && { key: 'role', label: 'Role', render: (u) => roleLabel(u.role), sort: (u) => u.role, csv: (u) => roleLabel(u.role) },
    { key: 'place', label: 'Location', render: (u) => place(u) || '—', sort: (u) => place(u), csv: place },
    role !== 'buyer' && {
      key: 'listings', label: 'Listings', align: 'right', render: (u) => (u.role === 'farmer' ? fmt(u.listings) : '—'), sort: (u) => u.listings,
    },
    role !== 'farmer' && {
      key: 'credits', label: 'Credits', align: 'right', render: (u) => (u.role === 'buyer' ? fmt(u.contactCredits) : '—'), sort: (u) => u.contactCredits, csv: (u) => u.contactCredits,
    },
    {
      key: 'unlocks', label: role === 'farmer' ? 'Contacts' : 'Unlocks', align: 'right',
      render: (u) => fmt(u.role === 'farmer' ? u.unlocksReceived : u.unlocksMade),
      sort: (u) => (u.role === 'farmer' ? u.unlocksReceived : u.unlocksMade),
      csv: (u) => (u.role === 'farmer' ? u.unlocksReceived : u.unlocksMade),
    },
    { key: 'status', label: 'Status', render: (u) => <StatusBadge status={u.status} />, sort: (u) => u.status },
    { key: 'joinedAt', label: 'Joined', render: (u) => date(u.joinedAt), sort: (u) => u.joinedAt, csv: (u) => date(u.joinedAt) },
    { key: 'lastLogin', label: 'Last Login', render: (u) => dateTime(u.lastLogin), sort: (u) => u.lastLogin ?? '', csv: (u) => dateTime(u.lastLogin) },
    { key: 'actions', label: 'Actions', render: menu, csv: false },
  ].filter(Boolean)

  const states = [...new Set(rows.map((u) => u.state).filter(Boolean))].sort()
  const districts = [...new Set(rows.map((u) => u.district).filter(Boolean))].sort()

  return (
    <ListPage
      title={title}
      subtitle={role ? `Every ${role} registered on KrushiSetu.` : 'Every farmer and buyer registered on KrushiSetu.'}
      crumbs={[['Dashboard', '/admin'], [title]]}
      noun={noun}
      exportName={noun}
      exportColumns={[
        { label: 'ID', value: (u) => u.id },
        { label: 'Name', value: (u) => u.name },
        { label: 'Mobile', value: (u) => u.phone },
        { label: 'Role', value: (u) => roleLabel(u.role) },
        { label: 'Village', value: (u) => u.village },
        { label: 'Taluka', value: (u) => u.taluka },
        { label: 'District', value: (u) => u.district },
        { label: 'State', value: (u) => u.state },
        { label: 'Listings', value: (u) => (u.role === 'farmer' ? u.listings : '') },
        { label: 'Contact credits', value: (u) => (u.role === 'buyer' ? u.contactCredits : '') },
        { label: 'Unlocks', value: (u) => (u.role === 'farmer' ? u.unlocksReceived : u.unlocksMade) },
        { label: 'Status', value: (u) => u.status },
        { label: 'Block reason', value: (u) => u.blockReason },
        { label: 'Joined', value: (u) => date(u.joinedAt) },
        { label: 'Last login', value: (u) => dateTime(u.lastLogin) },
      ]}
      rows={rows}
      dateField="joinedAt"
      initialSort={{ key: 'joinedAt', dir: 'desc' }}
      empty={tableEmpty(result, noun)}
      before={<MoreNote more={result.more} />}
      stats={
        <StatGrid>
          <StatCard label={`Total ${title}`} value={fmt(rows.length)} icon={role === 'buyer' ? Store : role === 'farmer' ? Tractor : Users} />
          <StatCard label="Active" value={fmt(rows.length - blocked)} icon={ShieldCheck} tone="teal" />
          <StatCard label="Blocked" value={fmt(blocked)} icon={Ban} tone="red" to={`?status=blocked`} />
          <StatCard label="Joined in last 7 days" value={fmt(rows.filter((u) => inRange(u.joinedAt, '7d')).length)} icon={UserPlus} tone="blue" to="?range=7d&filters=1" />
        </StatGrid>
      }
      searchPlaceholder="Search name, mobile number, district…"
      searchText={(u) => `${u.name} ${u.phone} ${u.district} ${u.state} ${u.village} ${u.taluka}`}
      filters={[
        { key: 'status', label: 'Status', options: [['active', 'Active'], ['blocked', 'Blocked']], quick: true },
        !role && { key: 'role', label: 'Role', options: [['farmer', 'Farmers'], ['buyer', 'Buyers']], quick: true },
        { key: 'state', label: 'State', options: states, quick: Boolean(role) },
        { key: 'district', label: 'District', options: districts },
      ].filter(Boolean)}
      columns={columns}
    />
  )
}
