import { useState } from 'react'
import { Download, Play, Save } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { downloadCsv } from '../../lib/csv.js'
import { updateRecord, useDb } from '../../lib/db.js'
import { inRange, rangeLabels } from '../../lib/derive.js'
import { fmt, inr } from '../../lib/format.js'
import { groupRows, saveReport, sources } from '../../lib/reports.js'
import { toast } from '../../lib/toast.js'
import { Button, Card, PageHeader } from '../../ui/basics.jsx'
import { DataTable } from '../../ui/DataTable.jsx'
import { Checkbox, Field, Select } from '../../ui/Form.jsx'

const sourceIds = ['users', 'crops', 'requirements', 'connections', 'transactions', 'subscriptions']

function defaults(all, sourceId) {
  return { source: sourceId, columns: all[sourceId].columns.slice(0, 6).map((c) => c.id), range: '30d', status: '', group: '' }
}

// Custom report builder (RP09): choose data, columns, period, status and grouping.
export default function CustomReport() {
  const db = useDb()
  const all = sources(db)
  const [params] = useSearchParams()
  const saved = db.savedReports.find((r) => r.id === params.get('report') && r.type === 'custom')
  const [config, setConfig] = useState(() => (saved ? { ...defaults(all, saved.source), ...saved } : defaults(all, 'users')))
  const [applied, setApplied] = useState(config)

  // Opening another saved report from the overview resets the builder to it.
  const [seen, setSeen] = useState(saved?.id)
  if (saved?.id !== seen) {
    setSeen(saved?.id)
    const next = saved ? { ...defaults(all, saved.source), ...saved } : defaults(all, 'users')
    setConfig(next)
    setApplied(next)
  }

  const source = all[config.source]
  const statusCol = source.columns.find((c) => c.id === 'status')
  const statuses = statusCol ? [...new Set(source.rows().map(statusCol.value))].sort() : []

  const run = all[applied.source]
  const runStatus = run.columns.find((c) => c.id === 'status')
  const rows = run.rows().filter((r) => inRange(r[run.dateField], applied.range) && (!applied.status || runStatus?.value(r) === applied.status))
  const cols = run.columns.filter((c) => applied.columns.includes(c.id))
  const group = run.groups.find((g) => g.id === applied.group)
  const grouped = group ? groupRows(rows, group, run.metric) : null
  const dirty = JSON.stringify(config) !== JSON.stringify(applied)

  const toggle = (id) => setConfig({ ...config, columns: config.columns.includes(id) ? config.columns.filter((c) => c !== id) : [...config.columns, id] })

  function exportCsv() {
    if (grouped) {
      downloadCsv(`custom-${run.noun}-by-${group.id}`, [{ label: group.label, value: (g) => g.key }, { label: 'Count', value: (g) => g.count }, ...(run.metric ? [{ label: run.metric.label, value: (g) => Math.round(g.total) }] : [])], grouped)
    } else {
      downloadCsv(`custom-${run.noun}`, cols.map((c) => ({ label: c.label, value: c.value })), rows)
    }
  }

  return (
    <div>
      <PageHeader
        title={saved ? saved.name : 'Custom Report'}
        subtitle="Build a report from any data on the platform."
        crumbs={[['Dashboard', '/admin'], ['Reports', '/admin/reports'], ['Custom Report']]}
        actions={
          <>
            <Button
              variant="secondary"
              icon={Save}
              onClick={() => {
                if (saved) {
                  updateRecord('savedReports', saved.id, { ...applied })
                  toast(`Updated “${saved.name}”`)
                } else saveReport({ type: 'custom', ...applied })
              }}
            >
              {saved ? 'Update Saved' : 'Save Report'}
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
              if (!config.columns.length) return toast('Pick at least one column', 'error')
              setApplied(config)
            }}
          >
            <Field label="Data Source">
              {({ id }) => <Select id={id} options={sourceIds.map((s) => [s, all[s].label])} value={config.source} onChange={(e) => setConfig(defaults(all, e.target.value))} />}
            </Field>
            <Field label="Period">{({ id }) => <Select id={id} options={Object.entries(rangeLabels)} value={config.range} onChange={(e) => setConfig({ ...config, range: e.target.value })} />}</Field>
            {statusCol && (
              <Field label="Status">{({ id }) => <Select id={id} placeholder="Any status" options={statuses} value={config.status} onChange={(e) => setConfig({ ...config, status: e.target.value })} />}</Field>
            )}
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

        <Card
          title="Preview"
          subtitle={`${run.label} · ${rangeLabels[applied.range]}${applied.status ? ` · ${applied.status}` : ''} · ${fmt(rows.length)} ${run.noun}`}
          bodyClass="pt-1"
        >
          {grouped ? (
            <DataTable
              noun="groups"
              rows={grouped.map((g) => ({ ...g, id: g.key }))}
              columns={[
                { key: 'key', label: group.label, render: (g) => <span className="font-medium text-gray-900">{g.key}</span>, sort: group.order ? (g) => g.order : (g) => g.key },
                { key: 'count', label: 'Count', render: (g) => fmt(g.count), sort: (g) => g.count, align: 'right' },
                ...(run.metric ? [{ key: 'total', label: run.metric.label, render: (g) => (run.metric.money ? inr(g.total) : fmt(g.total)), sort: (g) => g.total, align: 'right' }] : []),
                { key: 'share', label: 'Share', render: (g) => `${((g.count / rows.length) * 100).toFixed(1)}%`, align: 'right' },
              ]}
            />
          ) : (
            <DataTable noun={run.noun} rows={rows} columns={cols.map((c) => ({ key: c.id, label: c.label, render: c.label.includes('(₹') ? (row) => inr(c.value(row)) : c.value, sort: c.value, align: c.label.includes('(₹') ? 'right' : undefined }))} />
          )}
        </Card>
      </div>
    </div>
  )
}
