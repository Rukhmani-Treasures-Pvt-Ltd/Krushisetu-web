import { useState } from 'react'
import { Download, Play, Save } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router'
import { downloadCsv } from '../../lib/csv.js'
import { fmt, inr, rangeLabels } from '../../lib/format.js'
import { groupRows, reportPath, SAVED_PATH, saveReport, sources, updateReport } from '../../lib/reports.js'
import { useServer } from '../../lib/server.js'
import { useAdmin } from '../../lib/session.js'
import { toast } from '../../lib/toast.js'
import { Button, Card, PageHeader } from '../../ui/basics.jsx'
import { DataTable } from '../../ui/DataTable.jsx'
import { Checkbox, Field, Select } from '../../ui/Form.jsx'
import { LoadError, Loading } from '../../ui/Live.jsx'
import { ReportNotes } from './ReportPage.jsx'
import { csvColumns, reportColumns } from './reportColumns.jsx'

const sourceIds = Object.keys(sources)

function defaults(sourceId) {
  return { source: sourceId, columns: sources[sourceId].columns.slice(0, 6).map((c) => c.id), range: '30d', status: '', group: '' }
}

// A saved custom report → builder settings (unknown columns or groups are dropped).
function fromSaved(report) {
  if (!sources[report.source]) return defaults('users')
  const base = defaults(report.source)
  const known = new Set(sources[report.source].columns.map((c) => c.id))
  const columns = (report.config.columns ?? base.columns).filter((id) => known.has(id))
  const group = sources[report.source].groups.some((g) => g.id === report.config.group) ? report.config.group : ''
  return { ...base, ...report.config, source: report.source, columns: columns.length ? columns : base.columns, group }
}

const toConfig = ({ range, status, group, columns }) => ({ range, status, group, columns })

// Custom report builder: choose the data, columns, period, status and grouping.
export default function CustomReport() {
  const [params] = useSearchParams()
  const id = Number(params.get('report')) || null
  const savedList = useServer(id ? SAVED_PATH : null)
  const saved = id ? savedList.data?.find((r) => r.id === id && r.kind === 'custom') : undefined
  if (id && !saved) {
    return (
      <div>
        <PageHeader title="Custom Report" crumbs={[['Dashboard', '/admin'], ['Reports', '/admin/reports'], ['Custom Report']]} />
        <Card>
          {savedList.status === 'error' ? (
            <LoadError error={savedList.error} onRetry={savedList.reload} />
          ) : savedList.data && !savedList.loading ? (
            <p className="py-10 text-center text-sm text-gray-500">This saved report was deleted.</p>
          ) : (
            <Loading />
          )}
        </Card>
      </div>
    )
  }
  return <Builder key={saved?.id ?? 'new'} saved={saved} />
}

function Builder({ saved }) {
  const admin = useAdmin()
  const navigate = useNavigate()
  const [config, setConfig] = useState(() => (saved ? fromSaved(saved) : defaults('users')))
  const [applied, setApplied] = useState(config)
  const canUpdate = saved && (admin?.isSuperuser || saved.createdById === admin?.id)

  const source = sources[config.source]
  const run = sources[applied.source]
  const { data, status, error, reload } = useServer(reportPath(applied.source, applied.range))
  const allRows = data?.rows ?? []
  // Status choices come from the loaded rows of the chosen data source.
  const statuses = config.source === applied.source ? [...new Set(allRows.map(run.status))].sort() : []
  const rows = applied.status ? allRows.filter((r) => run.status(r) === applied.status) : allRows
  const cols = run.columns.filter((c) => applied.columns.includes(c.id))
  const group = run.groups.find((g) => g.id === applied.group)
  const grouped = group ? groupRows(rows, group, run.metric) : null
  const dirty = JSON.stringify(config) !== JSON.stringify(applied)

  const toggle = (colId) => setConfig({ ...config, columns: config.columns.includes(colId) ? config.columns.filter((c) => c !== colId) : [...config.columns, colId] })

  function exportCsv() {
    if (grouped) {
      downloadCsv(
        `custom-${applied.source}-by-${group.id}`,
        [{ label: group.label, value: (g) => g.key }, { label: 'Count', value: (g) => g.count }, ...(run.metric ? [{ label: run.metric.label, value: (g) => Math.round(g.total) }] : [])],
        grouped,
      )
    } else downloadCsv(`custom-${applied.source}`, csvColumns(cols), rows)
  }

  async function save() {
    if (canUpdate) return updateReport(saved, toConfig(applied))
    const created = await saveReport({ kind: 'custom', source: applied.source, config: toConfig(applied) })
    if (created) navigate(`/admin/reports/custom?report=${created.id}`, { replace: true })
  }

  return (
    <div>
      <PageHeader
        title={saved ? saved.name : 'Custom Report'}
        subtitle={saved ? `Saved by ${saved.createdBy}` : 'Build a report from any data on the platform.'}
        crumbs={[['Dashboard', '/admin'], ['Reports', '/admin/reports'], ['Custom Report']]}
        actions={
          <>
            <Button variant="secondary" icon={Save} onClick={save}>
              {canUpdate ? 'Update Saved' : saved ? 'Save as New' : 'Save Report'}
            </Button>
            <Button icon={Download} onClick={exportCsv} disabled={!rows.length}>
              Export CSV
            </Button>
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[320px_1fr]">
        <Card title="Report Builder">
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (!config.columns.length && !config.group) return toast('Pick at least one column', 'error')
              setApplied(config)
            }}
          >
            <Field label="Data Source">
              {({ id }) => <Select id={id} options={sourceIds.map((s) => [s, sources[s].label])} value={config.source} onChange={(e) => setConfig(defaults(e.target.value))} />}
            </Field>
            <Field label="Period">{({ id }) => <Select id={id} options={Object.entries(rangeLabels)} value={config.range} onChange={(e) => setConfig({ ...config, range: e.target.value })} />}</Field>
            <Field label="Status" hint={statuses.length ? undefined : 'Run the report to see the statuses it has'}>
              {({ id }) => <Select id={id} placeholder="Any status" options={[...new Set([...statuses, config.status].filter(Boolean))]} value={config.status} onChange={(e) => setConfig({ ...config, status: e.target.value })} />}
            </Field>
            <Field label="Group By" hint="Shows one row per group with counts">
              {({ id }) => <Select id={id} placeholder="No grouping (all rows)" options={source.groups.map((g) => [g.id, g.label])} value={config.group} onChange={(e) => setConfig({ ...config, group: e.target.value })} />}
            </Field>
            <fieldset disabled={Boolean(config.group)} className="disabled:opacity-50">
              <legend className="mb-2 flex w-full items-center justify-between text-sm font-semibold text-gray-900">
                Columns
                <span className="flex gap-2 text-xs font-normal">
                  <button type="button" className="text-green-700 hover:underline" onClick={() => setConfig({ ...config, columns: source.columns.map((c) => c.id) })}>
                    All
                  </button>
                  <button type="button" className="text-green-700 hover:underline" onClick={() => setConfig({ ...config, columns: [] })}>
                    None
                  </button>
                </span>
              </legend>
              <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                {source.columns.map((c) => (
                  <Checkbox key={c.id} label={c.label} checked={config.columns.includes(c.id)} onChange={() => toggle(c.id)} />
                ))}
              </div>
            </fieldset>
            <Button type="submit" icon={Play} variant={dirty ? 'primary' : 'secondary'} className="w-full">
              {dirty ? 'Run Report' : 'Report is up to date'}
            </Button>
          </form>
        </Card>

        <div className="min-w-0">
          {data && <ReportNotes data={data} type={applied.source} />}
          <Card
            title="Preview"
            subtitle={`${run.label} · ${rangeLabels[applied.range]}${applied.status ? ` · ${applied.status}` : ''} · ${data ? fmt(rows.length) : '…'} ${run.noun}`}
            bodyClass="pt-1"
          >
            {!data ? (
              status === 'error' ? <LoadError error={error} onRetry={reload} /> : <Loading label="Loading report…" />
            ) : grouped ? (
              <DataTable
                noun="groups"
                caption={`${run.label} by ${group.label}`}
                rows={grouped.map((g) => ({ ...g, id: g.key }))}
                columns={[
                  { key: 'key', label: group.label, render: (g) => <span className="font-medium text-gray-900">{g.key}</span>, sort: group.order ? (g) => g.order : (g) => g.key },
                  { key: 'count', label: 'Count', render: (g) => fmt(g.count), sort: (g) => g.count, align: 'right' },
                  ...(run.metric ? [{ key: 'total', label: run.metric.label, render: (g) => (run.metric.money ? inr(g.total) : fmt(g.total)), sort: (g) => g.total, align: 'right' }] : []),
                  { key: 'share', label: 'Share', render: (g) => `${((g.count / rows.length) * 100).toFixed(1)}%`, align: 'right' },
                ]}
              />
            ) : (
              <DataTable noun={run.noun} caption={`${run.label} records`} rows={rows} columns={reportColumns(run, cols)} />
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
