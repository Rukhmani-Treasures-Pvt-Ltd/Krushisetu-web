import { ArrowRight, Coins, FileText, Handshake, IndianRupee, Plus, Rocket, ShoppingBasket, Sprout, Trash2, Users } from 'lucide-react'
import { Link } from 'react-router'
import { date, fmt, rangeLabels } from '../../lib/format.js'
import { deleteReport, reportInfo, SAVED_PATH, savedReportLink, sources } from '../../lib/reports.js'
import { useServer } from '../../lib/server.js'
import { useAdmin } from '../../lib/session.js'
import { Card, LinkButton, PageHeader } from '../../ui/basics.jsx'
import { Pill } from '../../ui/Badge.jsx'
import { DataTable } from '../../ui/DataTable.jsx'
import { LoadError } from '../../ui/Live.jsx'

const icons = { users: Users, crops: Sprout, requirements: ShoppingBasket, connections: Handshake, credits: Coins, revenue: IndianRupee, boosts: Rocket }
const tones = {
  users: 'bg-green-100 text-green-700', crops: 'bg-lime-100 text-lime-700', requirements: 'bg-orange-100 text-orange-700', connections: 'bg-teal-100 text-teal-700',
  credits: 'bg-blue-100 text-blue-700', revenue: 'bg-violet-100 text-violet-700', boosts: 'bg-amber-100 text-amber-700',
}

// Reports overview: every report and the reports saved by staff (shared by everyone).
export default function ReportsOverview() {
  const admin = useAdmin()
  const counts = useServer('/admin/reports/summary/').data
  const saved = useServer(SAVED_PATH)
  const canChange = (r) => admin?.isSuperuser || r.createdById === admin?.id

  return (
    <div>
      <PageHeader
        title="Reports"
        subtitle="View, group and export records from every part of the platform."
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
                  <strong className="text-gray-900">{counts ? fmt(counts[type]) : '…'}</strong> {sources[type].noun} in 30 days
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

      <Card title="Saved Reports" subtitle="Saved by staff, with their period and grouping" bodyClass="pt-1">
        {saved.status === 'error' ? (
          <LoadError error={saved.error} onRetry={saved.reload} />
        ) : (
          <DataTable
            noun="saved reports"
            caption="Saved reports"
            rows={saved.data ?? []}
            empty={<p className="py-8 text-center text-sm text-gray-500">{saved.status === 'loading' ? 'Loading…' : 'No saved reports yet. Use Save on any report.'}</p>}
            columns={[
              { key: 'name', label: 'Report Name', render: (r) => <Link className="font-semibold text-gray-900 hover:text-green-700 hover:underline" to={savedReportLink(r)}>{r.name}</Link>, sort: (r) => r.name },
              {
                key: 'kind', label: 'Type', sort: (r) => r.kind,
                render: (r) => <Pill tone={r.kind === 'custom' ? 'violet' : 'green'}>{r.kind === 'custom' ? `Custom · ${sources[r.source]?.label ?? r.source}` : reportInfo[r.source]?.[0] ?? r.source}</Pill>,
              },
              { key: 'range', label: 'Period', render: (r) => rangeLabels[r.config.range ?? '30d'] ?? r.config.range },
              { key: 'createdBy', label: 'Saved By', render: (r) => r.createdBy, sort: (r) => r.createdBy },
              { key: 'created', label: 'Saved On', render: (r) => date(r.createdAt), sort: (r) => r.createdAt },
              {
                key: 'actions', label: 'Actions', render: (r) => (
                  <span className="flex items-center gap-1">
                    <LinkButton size="sm" variant="ghost" to={savedReportLink(r)}>
                      Open
                    </LinkButton>
                    {canChange(r) && (
                      <button
                        type="button"
                        aria-label={`Delete ${r.name}`}
                        title="Delete"
                        className="grid size-8 place-items-center rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-600"
                        onClick={() => deleteReport(r)}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    )}
                  </span>
                ),
              },
            ]}
          />
        )}
      </Card>
    </div>
  )
}
