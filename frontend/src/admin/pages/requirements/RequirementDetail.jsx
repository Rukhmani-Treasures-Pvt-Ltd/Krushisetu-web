import { useMemo, useState } from 'react'
import { Check, Copy, Handshake, Lock, MessageCircle, Pencil, Phone, RefreshCw, Sprout, Star, Trash2, X } from 'lucide-react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { connectFarmers, connectionExists } from '../../lib/connectionActions.js'
import { useDb } from '../../lib/db.js'
import { cropImage, cropName } from '../../lib/derive.js'
import { date, dateTime, fmt, inr } from '../../lib/format.js'
import { deleteRequirement, setRequirementStatus, setResponseStatus } from '../../lib/listingActions.js'
import { toast } from '../../lib/toast.js'
import { useParam } from '../../lib/useParam.js'
import { Button, Card, Empty, InfoList, LinkButton, PageHeader } from '../../ui/basics.jsx'
import { Pill, StatusBadge } from '../../ui/Badge.jsx'
import { IdLink, PersonCell } from '../../ui/cells.jsx'
import { DataTable } from '../../ui/DataTable.jsx'
import { Checkbox, Select } from '../../ui/Form.jsx'
import { Tabs } from '../../ui/Tabs.jsx'
import { Timeline } from '../../ui/Timeline.jsx'

export default function RequirementDetail() {
  const { id } = useParams()
  const db = useDb()
  const navigate = useNavigate()
  const [tab, setTab] = useParam('tab', 'overview')
  const q = db.requirements.find((r) => r.id === id)
  const people = useMemo(() => new Map(db.users.map((u) => [u.id, u])), [db.users])
  if (!q) return <Navigate to="/admin/requirements" replace />

  const buyer = people.get(q.buyerId)
  const connections = db.connections.filter((c) => c.requirementId === q.id)
  const title = `${cropName(q.crop)} – ${fmt(q.quantity)} ${q.unit}`

  return (
    <div>
      <PageHeader
        title="Requirement Details"
        crumbs={[['Dashboard', '/admin'], ['Buyer Requirements', '/admin/requirements'], [q.id]]}
        actions={
          <>
            <LinkButton to={`/admin/requirements/${q.id}/edit`} variant="secondary" icon={Pencil}>
              Edit
            </LinkButton>
            {q.status === 'closed' ? (
              <Button variant="outline" icon={RefreshCw} onClick={() => setRequirementStatus([q.id], 'open')}>
                Reopen
              </Button>
            ) : (
              <Button variant="danger-outline" icon={Lock} onClick={() => setRequirementStatus([q.id], 'closed')}>
                Close Requirement
              </Button>
            )}
            <Button
              variant="secondary"
              icon={Copy}
              onClick={() => {
                navigator.clipboard?.writeText(`${location.origin}/admin/requirements/${q.id}`)
                toast('Link copied')
              }}
            >
              Copy Link
            </Button>
            <Button variant="ghost" icon={Trash2} onClick={() => deleteRequirement(q, () => navigate('/admin/requirements'))} aria-label="Delete requirement" />
          </>
        }
      />

      <Card className="mb-4" bodyClass="flex flex-wrap gap-5 p-5">
        <div className="size-32 shrink-0 overflow-hidden rounded-xl bg-green-50">
          {cropImage(q.crop) ? <img src={cropImage(q.crop)} alt="" className="size-full object-cover" /> : <Sprout className="m-auto mt-10 size-10 text-green-300" aria-hidden="true" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-bold text-gray-900">{title}</h2>
            <StatusBadge status={q.status} />
            {q.priority && (
              <Pill tone="amber">
                <Star className="size-3 fill-current" aria-hidden="true" /> High priority
              </Pill>
            )}
          </div>
          <p className="mt-1 font-mono text-xs text-gray-500">Requirement ID: {q.id}</p>
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
            {[
              ['Buyer', buyer?.company ?? '—'],
              ['Required By', date(q.requiredBy)],
              ['Expected Price', `${inr(q.price)} / ${q.unit}`],
              ['Crop & Variety', `${cropName(q.crop)} (${q.variety})`],
              ['Quality', q.grade],
              ['Location', `${q.district}, MH`],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-gray-500">{label}</dt>
                <dd className="text-sm font-semibold text-gray-900">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Card>

      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        label="Requirement sections"
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'responses', label: 'Responses', count: q.responses.length },
          { id: 'match', label: 'Match Farmers' },
          { id: 'connections', label: 'Connections', count: connections.length },
          { id: 'timeline', label: 'Timeline' },
        ]}
      />

      {tab === 'overview' && (
        <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
          <Card title="Requirement Description">
            <p className="text-sm whitespace-pre-line text-gray-700">{q.description || 'No description added.'}</p>
            <div className="mt-5">
              <InfoList
                columns={2}
                items={[
                  ['Purchase Type', q.purchaseType],
                  ['Posted On', dateTime(q.createdAt)],
                  ['Notify Matching Farmers', q.notifyFarmers ? 'Yes' : 'No'],
                  ['Estimated Value', inr(q.quantity * q.price)],
                ]}
              />
            </div>
          </Card>
          <Card title="Buyer" action={buyer && <LinkButton to={`/admin/buyers/${buyer.id}`} variant="secondary" size="sm">Open Profile</LinkButton>}>
            {buyer ? (
              <div className="space-y-4">
                <PersonCell user={buyer} sub={buyer.company} />
                <InfoList items={[['Business', buyer.businessType], ['Mobile', `+91 ${buyer.phone}`], ['District', buyer.district], ['Plan', db.plans.find((p) => p.id === buyer.planId)?.name]]} />
              </div>
            ) : (
              <Empty title="Buyer account deleted" />
            )}
          </Card>
        </div>
      )}

      {tab === 'responses' && <Responses q={q} people={people} />}
      {tab === 'match' && <MatchFarmers q={q} db={db} />}

      {tab === 'connections' && (
        <Card bodyClass="pt-3" title="Connections from this Requirement">
          <DataTable
            noun="connections"
            rows={connections}
            columns={[
              { key: 'id', label: 'Connection', render: (c) => <IdLink to={`/admin/connections/${c.id}`}>{c.id}</IdLink> },
              { key: 'farmer', label: 'Farmer', render: (c) => <PersonCell user={people.get(c.farmerId)} /> },
              { key: 'qty', label: 'Quantity', render: (c) => `${fmt(c.quantity)} ${c.unit}`, align: 'right' },
              { key: 'price', label: 'Price', render: (c) => `${inr(c.price)}/${c.unit}`, align: 'right' },
              { key: 'date', label: 'Connected On', render: (c) => date(c.createdAt) },
              { key: 'status', label: 'Status', render: (c) => <StatusBadge status={c.status} /> },
            ]}
          />
        </Card>
      )}

      {tab === 'timeline' && <RequirementTimeline q={q} connections={connections} people={people} />}
    </div>
  )
}

function Responses({ q, people }) {
  const [view, setView] = useState('all')
  const groups = ['new', 'in_discussion', 'shortlisted', 'rejected']
  const rows = q.responses.filter((r) => view === 'all' || r.status === view).map((r) => ({ ...r, id: r.farmerId }))
  return (
    <Card bodyClass="">
      <div className="px-5 pt-4">
        <Tabs
          variant="pill"
          value={view}
          onChange={setView}
          label="Response status"
          tabs={[{ id: 'all', label: 'All Responses', count: q.responses.length }, ...groups.map((g) => ({ id: g, label: { new: 'New', in_discussion: 'In Discussion', shortlisted: 'Shortlisted', rejected: 'Rejected' }[g], count: q.responses.filter((r) => r.status === g).length }))]}
        />
      </div>
      <div className="pt-3">
        <DataTable
          noun="responses"
          rows={rows}
          empty={<Empty icon={MessageCircle} title="No farmer responses yet" text="Use Match Farmers to reach farmers who grow this crop." />}
          columns={[
            { key: 'farmer', label: 'Farmer', render: (r) => <PersonCell user={people.get(r.farmerId)} /> },
            { key: 'location', label: 'Location', render: (r) => `${people.get(r.farmerId)?.taluka ?? ''}, ${people.get(r.farmerId)?.district ?? ''}` },
            { key: 'qty', label: 'Offered Qty', render: (r) => `${fmt(r.quantity)} ${q.unit}`, align: 'right', sort: (r) => r.quantity },
            { key: 'price', label: `Price (₹/${q.unit})`, render: (r) => inr(r.price), align: 'right', sort: (r) => r.price },
            { key: 'at', label: 'Responded', render: (r) => date(r.at) },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
            {
              key: 'actions', label: 'Actions',
              render: (r) => (
                <span className="flex gap-1">
                  <a href={`tel:+91${people.get(r.farmerId)?.phone}`} className="grid size-8 place-items-center rounded-lg text-green-700 hover:bg-green-50" aria-label="Call farmer">
                    <Phone className="size-4" aria-hidden="true" />
                  </a>
                  {r.status !== 'shortlisted' && (
                    <Button size="sm" variant="secondary" icon={Star} onClick={() => setResponseStatus(q, r.farmerId, 'shortlisted')}>
                      Shortlist
                    </Button>
                  )}
                  {r.status !== 'rejected' && (
                    <Button size="sm" variant="ghost" icon={X} onClick={() => setResponseStatus(q, r.farmerId, 'rejected')} aria-label="Reject response" />
                  )}
                  {connectionExists(r.farmerId, q.buyerId, q.id) ? (
                    <Pill tone="green">Connected</Pill>
                  ) : (
                    <Button size="sm" icon={Handshake} onClick={() => connectFarmers(q, [r.farmerId])}>
                      Connect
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

// Farmers who grow the crop, scored by place, verification, stock and price (BR05).
function MatchFarmers({ q, db }) {
  const [selected, setSelected] = useState(() => new Set())
  const [sameDistrict, setSameDistrict] = useState(false)
  const [sort, setSort] = useState('match')
  const candidates = useMemo(() => {
    const stock = new Map()
    for (const l of db.listings) if (l.crop === q.crop && l.status === 'active') stock.set(l.farmerId, l)
    return db.users
      .filter((u) => u.role === 'farmer' && u.status === 'active' && (u.primaryCrop === q.crop || u.otherCrops.includes(q.crop) || stock.has(u.id)))
      .map((u) => {
        const listing = stock.get(u.id)
        const price = listing?.price ?? q.price
        let score = 70
        if (u.district === q.district) score += 15
        if (u.verified) score += 8
        if (listing) score += listing.quantity >= q.quantity / 2 ? 6 : 3
        score -= Math.min(12, Math.round((Math.abs(price - q.price) / q.price) * 100))
        return { id: u.id, user: u, listing, available: listing?.quantity ?? 0, price, score: Math.max(50, Math.min(99, score)), connected: connectionExists(u.id, q.buyerId, q.id) }
      })
  }, [db, q])
  const rows = candidates
    .filter((c) => !sameDistrict || c.user.district === q.district)
    .sort((a, b) => (sort === 'price' ? a.price - b.price : sort === 'qty' ? b.available - a.available : b.score - a.score))
  const chosen = [...selected].filter((fid) => rows.some((r) => r.id === fid && !r.connected))

  return (
    <Card bodyClass="">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <Pill tone="green">Crop: {cropName(q.crop)} ({q.variety})</Pill>
        <Pill tone="blue">Quantity: {fmt(q.quantity)} {q.unit}</Pill>
        <Pill tone="violet">Location: {q.district}</Pill>
        <Pill tone="amber">Grade: {q.grade}</Pill>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <Checkbox label={`Only ${q.district} district`} checked={sameDistrict} onChange={(e) => setSameDistrict(e.target.checked)} />
          <Select aria-label="Sort by" className="w-44" options={[['match', 'Sort: Best match'], ['price', 'Sort: Lowest price'], ['qty', 'Sort: Most stock']]} value={sort} onChange={(e) => setSort(e.target.value)} />
        </div>
      </div>
      <DataTable
        noun="farmers"
        rows={rows}
        selectable
        selected={selected}
        onSelect={setSelected}
        empty={<Empty title="No matching farmers" text="No active farmer grows this crop yet." />}
        columns={[
          { key: 'farmer', label: 'Farmer', render: (r) => <PersonCell user={r.user} /> },
          { key: 'place', label: 'Village / Taluka', render: (r) => `${r.user.village}, ${r.user.taluka}` },
          { key: 'district', label: 'District', render: (r) => r.user.district },
          { key: 'stock', label: 'Available Qty', render: (r) => (r.listing ? `${fmt(r.available)} ${r.listing.unit}` : '—'), align: 'right' },
          { key: 'price', label: `Price (₹/${q.unit})`, render: (r) => (r.listing ? inr(r.price) : '—'), align: 'right' },
          {
            key: 'score', label: 'Match',
            render: (r) => (
              <span className="flex items-center gap-2">
                <span className="h-1.5 w-16 rounded-full bg-gray-100">
                  <span className="block h-1.5 rounded-full bg-green-600" style={{ width: `${r.score}%` }} />
                </span>
                <span className="font-semibold text-gray-900">{r.score}%</span>
              </span>
            ),
          },
          {
            key: 'action', label: 'Action',
            render: (r) =>
              r.connected ? (
                <Pill tone="green">
                  <Check className="size-3" aria-hidden="true" /> Connected
                </Pill>
              ) : (
                <Button size="sm" variant="outline" onClick={() => connectFarmers(q, [r.id])}>
                  Connect
                </Button>
              ),
          },
        ]}
      />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 p-4">
        <p className="text-sm text-gray-600">{chosen.length} farmers selected</p>
        <Button
          icon={Handshake}
          disabled={!chosen.length}
          onClick={() => {
            connectFarmers(q, chosen)
            setSelected(new Set())
          }}
        >
          Create Connections
        </Button>
      </div>
    </Card>
  )
}

function RequirementTimeline({ q, connections, people }) {
  const events = [
    { at: q.createdAt, kind: 'requirement', title: 'Requirement Created', text: `${cropName(q.crop)} ${fmt(q.quantity)} ${q.unit} by ${people.get(q.buyerId)?.company ?? 'buyer'}` },
    ...q.responses.map((r) => ({ at: r.at, kind: 'message', title: 'Farmer Response', text: `${people.get(r.farmerId)?.name ?? 'Farmer'} offered ${fmt(r.quantity)} ${q.unit} at ${inr(r.price)}` })),
    ...connections.map((c) => ({ at: c.createdAt, kind: 'connection', title: 'Connection Created', text: `${people.get(c.buyerId)?.company ?? 'Buyer'} ↔ ${people.get(c.farmerId)?.name ?? 'Farmer'}`, link: `/admin/connections/${c.id}` })),
  ].sort((a, b) => b.at.localeCompare(a.at))
  const best = connections.find((c) => c.status === 'closed') ?? connections.find((c) => c.status === 'connected')
  return (
    <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
      <Card title="Requirement Timeline">
        <Timeline events={events} />
      </Card>
      <Card title="Current Status">
        <div className="mb-4">
          <StatusBadge status={q.status} />
        </div>
        <InfoList
          items={[
            ['Total Responses', fmt(q.responses.length)],
            ['Shortlisted', fmt(q.responses.filter((r) => r.status === 'shortlisted').length)],
            ['Connections Created', fmt(connections.length)],
            ['Final Quantity', best ? `${fmt(best.quantity)} ${best.unit}` : '—'],
            ['Final Price', best ? `${inr(best.price)} / ${best.unit}` : '—'],
          ]}
        />
      </Card>
    </div>
  )
}
