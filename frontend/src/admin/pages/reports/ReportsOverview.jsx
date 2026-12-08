import { ArrowRight, CreditCard, Download, FileText, Handshake, IndianRupee, Plus, ShoppingBasket, Sprout, Trash2, Users, WalletCards } from 'lucide-react'
import { Link } from 'react-router'
import { confirmAction } from '../../lib/confirm.js'
import { downloadCsv } from '../../lib/csv.js'
import { removeRecord, useDb } from '../../lib/db.js'
import { inRange, rangeLabels } from '../../lib/derive.js'
import { date, fmt } from '../../lib/format.js'
import { rangeIdFromLabel, reportInfo, sources } from '../../lib/reports.js'
import { toast } from '../../lib/toast.js'
import { Card, LinkButton, PageHeader } from '../../ui/basics.jsx'
import { Pill } from '../../ui/Badge.jsx'
import { DataTable } from '../../ui/DataTable.jsx'

const icons = { users: Users, crops: Sprout, transactions: CreditCard, revenue: IndianRupee, subscriptions: WalletCards, connections: Handshake, requirements: ShoppingBasket }
const tones = {
  users: 'bg-green-100 text-green-700', crops: 'bg-lime-100 text-lime-700', transactions: 'bg-blue-100 text-blue-700', revenue: 'bg-violet-100 text-violet-700',
  subscriptions: 'bg-amber-100 text-amber-700', connections: 'bg-teal-100 text-teal-700', requirements: 'bg-orange-100 text-orange-700',
}

function savedReportLink(r) {
  if (r.type === 'custom') return `/admin/reports/custom?report=${r.id}`
  const range = r.range in rangeLabels ? r.range : rangeIdFromLabel[r.range] ?? '30d'
  const params = new URLSearchParams()
  if (range !== '30d') params.set('range', range)
  if (r.group) params.set('group', r.group)
  return `/admin/reports/${r.type}${params.size ? `?${params}` : ''}`
}

// Reports overview (RP01): every report type and the reports saved by staff.
export default function ReportsOverview() {
  const db = useDb()
  const all = sources(db)
  const recent = (type) => all[type].rows().filter((row) => inRange(row[all[type].dateField], '30d')).length

  return (
    <div>
      <PageHeader
        title="Reports"
        subtitle="Generate, view and export reports on every part of the platform."
        crumbs={[['Dashboard', '/admin'], ['Reports']]}
        actions={
          <LinkButton to="/admin/reports/custom" icon={Plus}>
            Custom Report
          </LinkButton>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Object.entries(reportInfo).map(([type, [title, text]]) => {
          const Icon = icons[type]
          return (
            <Link key={type} to={`/admin/reports/${type}`} className="group flex flex-col rounded-2xl border border-gray-200 bg-white p-5 shadow-sm transition hover:border-green-600 hover:shadow-md">
              <span className={`grid size-11 place-items-center rounded-xl ${tones[type]}`}>
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <h2 className="mt-3 font-bold text-gray-900">{title}</h2>
              <p className="mt-1 flex-1 text-sm text-gray-600">{text}</p>
              <p className="mt-4 flex items-center justify-between text-sm">
                <span className="text-gray-500">
                  <strong className="text-gray-900">{fmt(recent(type))}</strong> {all[type].noun} in 30 days
                </span>
                <ArrowRight className="size-4 text-green-700 transition group-hover:translate-x-0.5" aria-hidden="true" />
              </p>
            </Link>
          )
        })}
        <Link to="/admin/reports/custom" className="group flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-gray-300 bg-white p-5 text-center transition hover:border-green-600">
          <FileText className="size-8 text-gray-400 group-hover:text-green-700" aria-hidden="true" />
          <p className="mt-2 font-bold text-gray-900">Build a Custom Report</p>
          <p className="mt-1 text-sm text-gray-600">Pick the data, columns and filters you need.</p>
        </Link>
      </div>

      <Card title="Saved Reports" subtitle="Open a saved report with its period and grouping" bodyClass="pt-1">
        <DataTable
          noun="saved reports"
          rows={[...db.savedReports].reverse()}
          empty={<p className="py-8 text-center text-sm text-gray-500">No saved reports yet. Use Save on any report.</p>}
          columns={[
            { key: 'name', label: 'Report Name', render: (r) => <Link className="font-semibold text-gray-900 hover:text-green-700 hover:underline" to={savedReportLink(r)}>{r.name}</Link>, sort: (r) => r.name },
            { key: 'type', label: 'Type', render: (r) => <Pill tone={r.type === 'custom' ? 'violet' : 'green'}>{r.type === 'custom' ? `Custom · ${all[r.source]?.label ?? ''}` : reportInfo[r.type]?.[0] ?? r.type}</Pill>, sort: (r) => r.type },
            { key: 'range', label: 'Period', render: (r) => rangeLabels[r.range] ?? r.range },
            { key: 'created', label: 'Created On', render: (r) => date(r.createdAt), sort: (r) => r.createdAt },
            {
              key: 'actions', label: 'Actions', render: (r) => (
                <span className="flex items-center gap-1">
                  <LinkButton size="sm" variant="ghost" to={savedReportLink(r)}>
                    Open
                  </LinkButton>
                  {r.type !== 'custom' && all[r.type] && (
                    <button
                      type="button"
                      aria-label={`Download ${r.name}`}
                      title="Download CSV"
                      className="grid size-8 place-items-center rounded-lg text-gray-600 hover:bg-gray-100"
                      onClick={() => {
                        const s = all[r.type]
                        const range = r.range in rangeLabels ? r.range : rangeIdFromLabel[r.range]
                        downloadCsv(r.name.toLowerCase().replace(/\s+/g, '-'), s.columns.map((c) => ({ label: c.label, value: c.value })), s.rows().filter((row) => inRange(row[s.dateField], range)))
                      }}
                    >
                      <Download className="size-4" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Delete ${r.name}`}
                    title="Delete"
                    className="grid size-8 place-items-center rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-600"
                    onClick={async () => {
                      const ok = await confirmAction({ title: `Delete “${r.name}”?`, danger: true, confirmLabel: 'Delete' })
                      if (ok === false) return
                      removeRecord('savedReports', r.id)
                      toast('Report deleted')
                    }}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </span>
              ),
            },
          ]}
        />
      </Card>
    </div>
  )
}
