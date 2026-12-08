import { useMemo, useState } from 'react'
import {
  BadgeCheck, Ban, Calendar, Check, Download, Eye, FileText, Handshake, LogOut, MapPin, MessageSquare, MoreHorizontal, Pencil,
  Plus, ShoppingBasket, Sprout, StickyNote, Trash2, Upload, UserCheck, UserX, WalletCards, X,
} from 'lucide-react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { addNote, deleteUser, exportUserData, setDocumentStatus, setUserStatus, verifyUser } from '../../lib/actions.js'
import { updateRecord, useDb } from '../../lib/db.js'
import { activityFor, cropName, loginHistory, personLink, subscriptionStatus } from '../../lib/derive.js'
import { date, dateTime, fmt, inr } from '../../lib/format.js'
import { sources } from '../../lib/reference.js'
import { useAdmin } from '../../lib/session.js'
import { toast } from '../../lib/toast.js'
import { useParam } from '../../lib/useParam.js'
import { Avatar, Button, Card, Empty, InfoList, LinkButton, PageHeader } from '../../ui/basics.jsx'
import { Pill, StatusBadge } from '../../ui/Badge.jsx'
import { CropCell, IdLink, PersonCell } from '../../ui/cells.jsx'
import { DataTable } from '../../ui/DataTable.jsx'
import { Select, Textarea } from '../../ui/Form.jsx'
import { MessageDialog } from '../../ui/MessageDialog.jsx'
import { Menu } from '../../ui/Overlay.jsx'
import { Tabs } from '../../ui/Tabs.jsx'
import { Timeline } from '../../ui/Timeline.jsx'
import { PlanDialog } from '../plans/PlanDialog.jsx'

function MiniStat({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-3">
      <span className="grid size-9 place-items-center rounded-lg bg-green-50 text-green-700">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div>
        <p className="text-xs text-gray-500">{label}</p>
        <p className="text-lg font-bold text-gray-900">{value}</p>
      </div>
    </div>
  )
}

export default function PersonDetail({ role }) {
  const { id } = useParams()
  const db = useDb()
  const admin = useAdmin()
  const navigate = useNavigate()
  const [tab, setTab] = useParam('tab', 'overview')
  const [dialog, setDialog] = useState(null) // 'message' | 'plan'
  const user = db.users.find((u) => u.id === id)

  const data = useMemo(() => {
    if (!user) return null
    const listings = db.listings.filter((l) => l.farmerId === user.id).reverse()
    const requirements = db.requirements.filter((q) => q.buyerId === user.id).reverse()
    const connections = db.connections.filter((c) => c.farmerId === user.id || c.buyerId === user.id).reverse()
    const transactions = db.transactions.filter((t) => t.userId === user.id).reverse()
    const subscription = db.subscriptions.filter((s) => s.userId === user.id && ['active', 'expiring'].includes(subscriptionStatus(s))).at(-1)
    return { listings, requirements, connections, transactions, subscription }
  }, [db, user])

  if (!user) return <Navigate to={role ? `/admin/${role}s` : '/admin/users'} replace />
  if (role && user.role !== role) return <Navigate to={personLink(user)} replace />

  const isFarmer = user.role === 'farmer'
  const base = isFarmer ? ['Farmers', '/admin/farmers'] : ['Buyers', '/admin/buyers']
  const plan = db.plans.find((p) => p.id === user.planId)
  const people = new Map(db.users.map((u) => [u.id, u]))

  const tabs = [
    { id: 'overview', label: 'Overview' },
    isFarmer ? { id: 'listings', label: 'Crop Listings', count: data.listings.length } : { id: 'requirements', label: 'Requirements', count: data.requirements.length },
    { id: 'connections', label: 'Connections', count: data.connections.length },
    { id: 'transactions', label: 'Transactions', count: data.transactions.length },
    { id: 'activity', label: 'Activity' },
    { id: 'logins', label: 'Login History' },
    { id: 'documents', label: 'Documents', count: user.documents.length },
    { id: 'notes', label: 'Notes', count: user.notes.length },
    { id: 'actions', label: 'Quick Actions' },
  ]

  const statusActions = [
    !user.verified && { label: 'Verify', icon: BadgeCheck, onClick: () => verifyUser(user) },
    user.status !== 'active' && { label: 'Activate', icon: UserCheck, onClick: () => setUserStatus(user, 'active') },
    user.status === 'active' && { label: 'Deactivate', icon: UserX, onClick: () => setUserStatus(user, 'inactive') },
  ]

  return (
    <div>
      <PageHeader title={isFarmer ? 'Farmer Details' : 'Buyer Details'} crumbs={[['Dashboard', '/admin'], base, [user.id]]} />

      <Card className="mb-4" bodyClass="p-5">
        <div className="flex flex-wrap items-start gap-4">
          <Avatar name={user.name} photo={user.photo} size="size-20 text-2xl" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-gray-900">{user.name}</h2>
              {user.verified ? <StatusBadge status="verified" /> : <Pill tone="amber">Not verified</Pill>}
              <StatusBadge status={user.status} />
            </div>
            {user.company && <p className="text-sm font-semibold text-gray-700">{user.company}</p>}
            <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-500">
              <span className="font-mono text-xs">{user.id}</span>
              <Pill tone={isFarmer ? 'green' : 'blue'}>{isFarmer ? 'Farmer' : 'Buyer'}</Pill>
              <span className="flex items-center gap-1">
                <MapPin className="size-3.5" aria-hidden="true" />
                {[user.village, user.taluka, user.district].filter(Boolean).join(', ')}
              </span>
              <span className="flex items-center gap-1">
                <Calendar className="size-3.5" aria-hidden="true" />
                Joined on {date(user.joinedAt)}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <LinkButton to={`${personLink(user)}/edit`} variant="secondary" icon={Pencil}>
              Edit
            </LinkButton>
            {user.status === 'blocked' ? (
              <Button variant="outline" icon={UserCheck} onClick={() => setUserStatus(user, 'active')}>
                Unblock
              </Button>
            ) : (
              <Button variant="danger-outline" icon={Ban} onClick={() => setUserStatus(user, 'blocked')}>
                Block
              </Button>
            )}
            <Button variant="secondary" icon={MessageSquare} onClick={() => setDialog('message')}>
              Send Message
            </Button>
            <Menu
              label="More actions"
              trigger={<MoreHorizontal className="size-4" aria-hidden="true" />}
              triggerClass="grid size-10 place-items-center rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              items={[
                ...statusActions,
                { label: 'View Activity', icon: Eye, onClick: () => setTab('activity') },
                { label: 'View Login History', icon: LogOut, onClick: () => setTab('logins') },
                { label: 'View Documents', icon: FileText, onClick: () => setTab('documents') },
                { label: 'Change Plan', icon: WalletCards, onClick: () => setDialog('plan') },
                { label: 'Export User Data', icon: Download, onClick: () => exportUserData(db, user) },
                { divider: true },
                { label: `Delete ${isFarmer ? 'Farmer' : 'Buyer'}`, icon: Trash2, danger: true, onClick: () => deleteUser(user, () => navigate(base[1])) },
              ]}
            />
          </div>
        </div>
      </Card>

      <Tabs tabs={tabs} value={tab} onChange={setTab} label="Profile sections" className="mb-4" />

      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-3">
            {isFarmer ? (
              <>
                <Card title="Personal Information">
                  <InfoList
                    items={[
                      ['Mobile', `+91 ${user.phone}`],
                      ['Email', user.email],
                      ['Gender', user.gender],
                      ['Date of Birth', user.dob ? date(user.dob) : ''],
                      ['Aadhaar Number', user.aadhaar],
                      ['Language', user.language],
                      ['Address', [user.village, user.taluka, user.district, user.state].filter(Boolean).join(', ')],
                    ]}
                  />
                </Card>
                <Card title="Farming Information">
                  <InfoList
                    items={[
                      ['Primary Crop', cropName(user.primaryCrop)],
                      ['Other Crops', user.otherCrops.map(cropName).join(', ')],
                      ['Total Land', `${user.landAcres} Acres`],
                      ['Irrigation', user.irrigation],
                      ['Experience', user.experience ? `${user.experience} Years` : ''],
                    ]}
                  />
                </Card>
              </>
            ) : (
              <>
                <Card title="Business Information">
                  <InfoList
                    items={[
                      ['Company', user.company],
                      ['Business Type', user.businessType],
                      ['Company Type', user.companyType],
                      ['GST Number', user.gst],
                      ['Purchase Category', user.purchaseCategories.join(', ')],
                      ['Annual Volume', user.purchaseVolume],
                    ]}
                  />
                </Card>
                <Card title="Contact & Location">
                  <InfoList
                    items={[
                      ['Contact Person', user.name],
                      ['Mobile', `+91 ${user.phone}`],
                      ['Alternate', user.altPhone ? `+91 ${user.altPhone}` : ''],
                      ['Email', user.email],
                      ['Location', [user.taluka, user.district].filter(Boolean).join(', ')],
                      ['Language', user.language],
                    ]}
                  />
                </Card>
              </>
            )}
            <Card title="Plan & Status">
              <InfoList
                items={[
                  ['Account Status', <StatusBadge key="s" status={user.status} />],
                  ['Verification', user.verified ? <StatusBadge key="v" status="verified" /> : <Pill key="v" tone="amber">Pending</Pill>],
                  ['Plan', plan?.name ?? 'Free Plan'],
                  ['Valid Till', data.subscription ? date(data.subscription.end) : '—'],
                  ['Last Login', dateTime(user.lastLogin)],
                  ['Login Count', fmt(user.loginCount)],
                  ['Registered via', sources[user.source]],
                ]}
              />
              <Button variant="outline" size="sm" className="mt-4 w-full" icon={WalletCards} onClick={() => setDialog('plan')}>
                {data.subscription ? 'Change Plan' : 'Assign a Plan'}
              </Button>
            </Card>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {isFarmer ? (
              <>
                <MiniStat icon={Sprout} label="Total Crop Listings" value={fmt(data.listings.length)} />
                <MiniStat icon={Check} label="Active Listings" value={fmt(data.listings.filter((l) => l.status === 'active').length)} />
                <MiniStat icon={Handshake} label="Connections" value={fmt(data.connections.length)} />
                <MiniStat icon={Eye} label="Listing Views" value={fmt(data.listings.reduce((s, l) => s + l.views, 0))} />
              </>
            ) : (
              <>
                <MiniStat icon={ShoppingBasket} label="Total Requirements" value={fmt(data.requirements.length)} />
                <MiniStat icon={Check} label="Open Requirements" value={fmt(data.requirements.filter((q) => q.status === 'open').length)} />
                <MiniStat icon={Handshake} label="Connections" value={fmt(data.connections.length)} />
                <MiniStat icon={WalletCards} label="Total Spent" value={inr(data.transactions.filter((t) => t.status === 'successful').reduce((s, t) => s + t.amount, 0))} />
              </>
            )}
          </div>
        </div>
      )}

      {tab === 'listings' && (
        <Card
          bodyClass=""
          title="Crop Listings"
          action={
            <LinkButton to={`/admin/listings/new?farmer=${user.id}`} icon={Plus} size="sm">
              Add Crop Listing
            </LinkButton>
          }
        >
          <div className="pt-3">
            <DataTable
              noun="listings"
              rows={data.listings}
              numbered
              columns={[
                { key: 'crop', label: 'Crop', render: (l) => <CropCell crop={l.crop} sub={l.variety} to={`/admin/listings/${l.id}`} /> },
                { key: 'qty', label: 'Quantity', render: (l) => `${fmt(l.quantity)} ${l.unit}`, align: 'right' },
                { key: 'price', label: 'Expected Price', render: (l) => `${inr(l.price)} / ${l.unit}`, align: 'right' },
                { key: 'from', label: 'Available From', render: (l) => date(l.availableFrom) },
                { key: 'status', label: 'Status', render: (l) => <StatusBadge status={l.status} /> },
                { key: 'id', label: 'Listing', render: (l) => <IdLink to={`/admin/listings/${l.id}`}>{l.id}</IdLink> },
              ]}
            />
          </div>
        </Card>
      )}

      {tab === 'requirements' && (
        <Card
          bodyClass=""
          title="Buyer Requirements"
          action={
            <LinkButton to={`/admin/requirements/new?buyer=${user.id}`} icon={Plus} size="sm">
              Add Requirement
            </LinkButton>
          }
        >
          <div className="pt-3">
            <DataTable
              noun="requirements"
              rows={data.requirements}
              numbered
              columns={[
                { key: 'crop', label: 'Crop', render: (q) => <CropCell crop={q.crop} sub={q.variety} to={`/admin/requirements/${q.id}`} /> },
                { key: 'qty', label: 'Quantity', render: (q) => `${fmt(q.quantity)} ${q.unit}`, align: 'right' },
                { key: 'price', label: 'Expected Price', render: (q) => `${inr(q.price)} / ${q.unit}`, align: 'right' },
                { key: 'by', label: 'Required By', render: (q) => date(q.requiredBy) },
                { key: 'responses', label: 'Responses', render: (q) => q.responses.length, align: 'right' },
                { key: 'status', label: 'Status', render: (q) => <StatusBadge status={q.status} /> },
              ]}
            />
          </div>
        </Card>
      )}

      {tab === 'connections' && <ConnectionsTab user={user} connections={data.connections} people={people} />}

      {tab === 'transactions' && (
        <Card bodyClass="" title="Transactions">
          <div className="pt-3">
            <DataTable
              noun="transactions"
              rows={data.transactions}
              columns={[
                { key: 'id', label: 'Transaction ID', render: (t) => <IdLink to={`/admin/transactions/${t.id}`}>{t.id}</IdLink> },
                { key: 'plan', label: 'Plan', render: (t) => db.plans.find((p) => p.id === t.planId)?.name ?? '—' },
                { key: 'amount', label: 'Amount', render: (t) => inr(t.amount), align: 'right' },
                { key: 'method', label: 'Payment Mode', render: (t) => t.method },
                { key: 'status', label: 'Status', render: (t) => <StatusBadge status={t.status} /> },
                { key: 'date', label: 'Date', render: (t) => dateTime(t.createdAt) },
              ]}
            />
          </div>
        </Card>
      )}

      {tab === 'activity' && (
        <Card title={`${isFarmer ? 'Farmer' : 'Buyer'} Activity`} subtitle="Logins, listings, connections and payments">
          <Timeline events={activityFor(db, user).slice(0, 40)} />
        </Card>
      )}

      {tab === 'logins' && (
        <Card bodyClass="" title="Login History" subtitle="Last 10 sign-ins">
          <div className="pt-3">
            <DataTable
              noun="logins"
              rows={loginHistory(user)}
              numbered
              columns={[
                { key: 'at', label: 'Date & Time', render: (l) => dateTime(l.at) },
                { key: 'device', label: 'Device', render: (l) => l.device },
                { key: 'app', label: 'App / Browser', render: (l) => l.app },
                { key: 'ip', label: 'IP Address', render: (l) => <span className="font-mono text-xs">{l.ip}</span> },
                { key: 'location', label: 'Location', render: (l) => l.location },
                { key: 'status', label: 'Result', render: (l) => <StatusBadge status={l.status === 'success' ? 'successful' : 'failed'} /> },
              ]}
            />
          </div>
        </Card>
      )}

      {tab === 'documents' && <DocumentsTab user={user} />}
      {tab === 'notes' && <NotesTab user={user} adminName={admin.name} />}

      {tab === 'actions' && (
        <Card title="Quick Actions">
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {[
              { label: user.verified ? 'Verified' : `Verify ${isFarmer ? 'Farmer' : 'Buyer'}`, icon: BadgeCheck, tone: 'text-green-700 bg-green-50', onClick: () => verifyUser(user), disabled: user.verified },
              user.status === 'blocked'
                ? { label: 'Unblock', icon: UserCheck, tone: 'text-green-700 bg-green-50', onClick: () => setUserStatus(user, 'active') }
                : { label: `Block ${isFarmer ? 'Farmer' : 'Buyer'}`, icon: Ban, tone: 'text-red-600 bg-red-50', onClick: () => setUserStatus(user, 'blocked') },
              user.status === 'inactive'
                ? { label: 'Reactivate', icon: UserCheck, tone: 'text-green-700 bg-green-50', onClick: () => setUserStatus(user, 'active') }
                : { label: 'Deactivate', icon: UserX, tone: 'text-amber-700 bg-amber-50', onClick: () => setUserStatus(user, 'inactive') },
              { label: 'Change Plan', icon: WalletCards, tone: 'text-violet-700 bg-violet-50', onClick: () => setDialog('plan') },
              { label: 'Send Notification', icon: MessageSquare, tone: 'text-blue-700 bg-blue-50', onClick: () => setDialog('message') },
              { label: 'Add Note', icon: StickyNote, tone: 'text-yellow-800 bg-yellow-50', onClick: () => setTab('notes') },
              {
                label: 'Sign Out Everywhere', icon: LogOut, tone: 'text-gray-700 bg-gray-100',
                onClick: () => {
                  updateRecord('users', user.id, { sessionsRevokedAt: new Date().toISOString() })
                  toast(`${user.name} will be asked to log in again`)
                },
              },
              { label: 'Export User Data', icon: Download, tone: 'text-teal-700 bg-teal-50', onClick: () => exportUserData(db, user) },
              { label: `Delete ${isFarmer ? 'Farmer' : 'Buyer'}`, icon: Trash2, tone: 'text-red-600 bg-red-50', onClick: () => deleteUser(user, () => navigate(base[1])) },
            ].map((a) => (
              <button
                key={a.label}
                type="button"
                onClick={a.onClick}
                disabled={a.disabled}
                className="flex flex-col items-center gap-2 rounded-xl border border-gray-200 p-4 text-sm font-semibold text-gray-800 transition hover:-translate-y-0.5 hover:border-green-600 hover:shadow-sm disabled:opacity-60 disabled:hover:translate-y-0"
              >
                <span className={`grid size-10 place-items-center rounded-full ${a.tone}`}>
                  <a.icon className="size-5" aria-hidden="true" />
                </span>
                {a.label}
              </button>
            ))}
          </div>
        </Card>
      )}

      {dialog === 'message' && <MessageDialog open onClose={() => setDialog(null)} user={user} adminName={admin.name} />}
      {dialog === 'plan' && <PlanDialog open onClose={() => setDialog(null)} user={user} />}
    </div>
  )
}

function ConnectionsTab({ user, connections, people }) {
  const [view, setView] = useState('connected')
  const isFarmer = user.role === 'farmer'
  const groups = {
    connected: connections.filter((c) => c.status === 'connected' || c.status === 'in_discussion' || c.status === 'closed'),
    requests: connections.filter((c) => c.status === 'requested'),
    cancelled: connections.filter((c) => c.status === 'cancelled'),
  }
  return (
    <Card bodyClass="">
      <div className="px-5 pt-4">
        <Tabs
          variant="pill"
          value={view}
          onChange={setView}
          label="Connection status"
          tabs={[
            { id: 'connected', label: `Connected ${isFarmer ? 'Buyers' : 'Farmers'}`, count: groups.connected.length },
            { id: 'requests', label: 'Connection Requests', count: groups.requests.length },
            { id: 'cancelled', label: 'Cancelled', count: groups.cancelled.length },
          ]}
        />
      </div>
      <div className="pt-3">
        <DataTable
          noun="connections"
          rows={groups[view]}
          numbered
          columns={[
            { key: 'other', label: isFarmer ? 'Buyer' : 'Farmer', render: (c) => <PersonCell user={people.get(isFarmer ? c.buyerId : c.farmerId)} sub={isFarmer ? people.get(c.buyerId)?.company : undefined} /> },
            { key: 'crop', label: 'Crop', render: (c) => cropName(c.crop) },
            { key: 'qty', label: 'Quantity', render: (c) => `${fmt(c.quantity)} ${c.unit}`, align: 'right' },
            { key: 'date', label: 'Contact Date', render: (c) => date(c.createdAt) },
            { key: 'status', label: 'Status', render: (c) => <StatusBadge status={c.status} /> },
            { key: 'id', label: 'Details', render: (c) => <IdLink to={`/admin/connections/${c.id}`}>{c.id}</IdLink> },
          ]}
        />
      </div>
    </Card>
  )
}

function DocumentsTab({ user }) {
  function upload(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    const type = event.target.form.elements.docType.value
    updateRecord('users', user.id, (u) => ({
      documents: [...u.documents, { id: `${u.id}-doc${Date.now()}`, type, file: file.name, uploadedAt: new Date().toISOString(), status: 'pending' }],
    }))
    toast(`${type} uploaded`)
  }
  const types = user.role === 'farmer' ? ['Aadhaar Card', 'PAN Card', '7/12 Utara (Land Record)', 'Bank Passbook', 'Profile Photo', 'Other'] : ['Aadhaar Card', 'PAN Card', 'GST Certificate', 'Shop Act Licence', 'Cancelled Cheque', 'Other']
  return (
    <Card
      bodyClass=""
      title="Documents"
      action={
        <form className="flex items-center gap-2" onSubmit={(e) => e.preventDefault()}>
          <Select name="docType" aria-label="Document type" options={types} className="w-48" />
          <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-green-700 px-4 text-sm font-semibold text-white hover:bg-green-800 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-green-700">
            <Upload className="size-4" aria-hidden="true" />
            Upload Document
            <input type="file" accept=".pdf,image/*" className="sr-only" onChange={upload} />
          </label>
        </form>
      }
    >
      <div className="pt-3">
        <DataTable
          noun="documents"
          rows={user.documents}
          empty={<Empty icon={FileText} title="No documents uploaded" text="Upload Aadhaar, land records or GST certificate to verify this account." />}
          columns={[
            { key: 'type', label: 'Document Type', render: (d) => <span className="font-semibold text-gray-900">{d.type}</span> },
            { key: 'file', label: 'File Name', render: (d) => <span className="flex items-center gap-1.5"><FileText className={`size-4 ${d.file.endsWith('.pdf') ? 'text-red-500' : 'text-blue-500'}`} aria-hidden="true" />{d.file}</span> },
            { key: 'uploaded', label: 'Uploaded On', render: (d) => date(d.uploadedAt) },
            { key: 'status', label: 'Status', render: (d) => <StatusBadge status={d.status} /> },
            {
              key: 'actions', label: 'Actions',
              render: (d) => (
                <span className="flex gap-1">
                  {d.status !== 'verified' && (
                    <Button size="sm" variant="outline" icon={Check} onClick={() => setDocumentStatus(user, d.id, 'verified')}>
                      Verify
                    </Button>
                  )}
                  {d.status !== 'rejected' && (
                    <Button size="sm" variant="danger-outline" icon={X} onClick={() => setDocumentStatus(user, d.id, 'rejected')}>
                      Reject
                    </Button>
                  )}
                </span>
              ),
            },
          ]}
        />
      </div>
    </Card>
  )
}

function NotesTab({ user, adminName }) {
  const [text, setText] = useState('')
  return (
    <Card title="Admin Notes" subtitle="Only visible to staff">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!text.trim()) return
          addNote(user, text.trim(), adminName)
          setText('')
        }}
        className="mb-5"
      >
        <label htmlFor="note" className="sr-only">
          New note
        </label>
        <Textarea id="note" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a note, e.g. ‘Called to confirm land record’" />
        <div className="mt-2 flex justify-end">
          <Button type="submit" icon={Plus} disabled={!text.trim()}>
            Add Note
          </Button>
        </div>
      </form>
      {user.notes.length === 0 ? (
        <Empty icon={StickyNote} title="No notes yet" />
      ) : (
        <ul className="space-y-3">
          {[...user.notes].reverse().map((n) => (
            <li key={n.id} className="rounded-lg border border-yellow-200 bg-yellow-50/60 p-3">
              <p className="text-sm text-gray-800">{n.text}</p>
              <p className="mt-1 text-xs text-gray-500">
                {n.by} · {dateTime(n.at)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
