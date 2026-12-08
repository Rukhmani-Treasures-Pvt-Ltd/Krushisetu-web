import { BarChart3, Download, FileSpreadsheet, Hash, Layers, Save, Sigma } from 'lucide-react'
import { Link } from 'react-router'
import { downloadCsv } from '../../lib/csv.js'
import { useDb } from '../../lib/db.js'
import { inRange, rangeLabels } from '../../lib/derive.js'
import { fmt, inr, inrShort, titleCase } from '../../lib/format.js'
import { groupRows, reportInfo, saveReport, sources } from '../../lib/reports.js'
import { useParam } from '../../lib/useParam.js'
import { Button, Card, PageHeader } from '../../ui/basics.jsx'
import { HBarList, LineChart } from '../../ui/charts.jsx'
import { SERIES } from '../../lib/chartColors.js'
import { DataTable } from '../../ui/DataTable.jsx'
import { Select } from '../../ui/Form.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'

// One built-in report: pick a period and a grouping, see the summary, chart and rows, export.
export default function ReportPage({ type }) {
  const db = useDb()
  const source = sources(db)[type]
  const [range, setRange] = useParam('range', '30d')
  const [groupId, setGroup] = useParam('group', source.groups[0].id)
  const group = source.groups.find((g) => g.id === groupId) ?? source.groups[0]
  const [title, subtitle] = reportInfo[type]
  const rows = source.rows().filter((r) => inRange(r[source.dateField], range))
  const metric = source.metric
  const grouped = groupRows(rows, group, metric)
  const total = metric ? rows.reduce((a, r) => a + metric.value(r), 0) : 0
  const show = (v) => (metric?.money ? inr(v) : fmt(v))
  const short = (v) => (metric?.money ? inrShort(v) : fmt(v))
  const byTime = Boolean(group.order)

  const exportAll = () =>
    downloadCsv(
      `${type}-report`,
      source.columns.map((c) => ({ label: c.label, value: c.value })),
      rows,
    )
  const exportSummary = () =>
    downloadCsv(
      `${type}-report-by-${group.id}`,
      [
        { label: group.label, value: (g) => g.key },
        { label: 'Count', value: (g) => g.count },
        ...(metric ? [{ label: metric.label, value: (g) => Math.round(g.total) }] : []),
      ],
      grouped,
    )

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={subtitle}
        crumbs={[['Dashboard', '/admin'], ['Reports', '/admin/reports'], [title]]}
        actions={
          <>
            <Select aria-label="Period" className="w-40" options={Object.entries(rangeLabels)} value={range} onChange={(e) => setRange(e.target.value === '30d' ? '' : e.target.value)} />
            <Select aria-label="Group by" className="w-44" options={source.groups.map((g) => [g.id, `By ${g.label}`])} value={group.id} onChange={(e) => setGroup(e.target.value === source.groups[0].id ? '' : e.target.value)} />
            <Button variant="secondary" icon={Save} onClick={() => saveReport({ type, range, group: group.id })}>
              Save
            </Button>
            <Button icon={Download} onClick={exportAll}>
              Export CSV
            </Button>
          </>
        }
      />

      <StatGrid className="mb-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={`${titleCase(source.noun)} (${rangeLabels[range]})`} value={fmt(rows.length)} icon={Hash} />
        <StatCard label={`${group.label} values`} value={fmt(grouped.length)} icon={Layers} tone="blue" />
        {metric && <StatCard label={`Total ${metric.label}`} value={short(total)} icon={Sigma} tone="violet" />}
        {metric && <StatCard label={`Average per ${source.noun.replace(/s$/, '')}`} value={short(rows.length ? total / rows.length : 0)} icon={BarChart3} tone="amber" />}
      </StatGrid>

      <div className="mb-4 grid gap-4 lg:grid-cols-[3fr_2fr]">
        <Card title={`${metric ? metric.label : source.label} by ${group.label}`} subtitle={rangeLabels[range]}>
          {grouped.length === 0 ? (
            <p className="py-10 text-center text-sm text-gray-500">No records in this period.</p>
          ) : byTime ? (
            <LineChart
              title={`${source.label} by month`}
              labels={grouped.map((g) => g.key)}
              format={metric ? show : fmt}
              yFormat={metric ? short : undefined}
              series={[{ name: metric ? metric.label : 'Count', color: SERIES.green, values: grouped.map((g) => (metric ? g.total : g.count)) }]}
            />
          ) : (
            <HBarList title={`${source.label} by ${group.label}`} format={metric ? short : fmt} items={grouped.slice(0, 10).map((g) => ({ label: g.key, value: metric ? g.total : g.count }))} />
          )}
        </Card>
        <Card title="Summary" action={<Button size="sm" variant="ghost" icon={FileSpreadsheet} onClick={exportSummary}>CSV</Button>} bodyClass="pt-1">
          <DataTable
            noun="groups"
            rows={grouped.map((g) => ({ ...g, id: g.key }))}
            pageSizes={[8]}
            columns={[
              { key: 'key', label: group.label, render: (g) => <span className="font-medium text-gray-900">{g.key}</span>, sort: byTime ? (g) => g.order : (g) => g.key },
              { key: 'count', label: 'Count', render: (g) => fmt(g.count), sort: (g) => g.count, align: 'right' },
              ...(metric ? [{ key: 'total', label: metric.label, render: (g) => short(g.total), sort: (g) => g.total, align: 'right' }] : []),
              { key: 'share', label: 'Share', render: (g) => `${rows.length ? ((g.count / rows.length) * 100).toFixed(1) : 0}%`, align: 'right' },
            ]}
          />
        </Card>
      </div>

      <Card title="Detailed Records" subtitle={`${fmt(rows.length)} ${source.noun}`} bodyClass="pt-1">
        <DataTable
          noun={source.noun}
          rows={rows}
          columns={source.columns.slice(0, 8).map((c, i) => ({
            key: c.id,
            label: c.label,
            render: i === 0 ? (row) => <Link className="font-mono text-xs font-semibold text-green-800 hover:underline" to={source.link(row)}>{c.value(row)}</Link> : c.label.includes('(₹') ? (row) => inr(c.value(row)) : c.value,
            align: c.label.includes('(₹') ? 'right' : undefined,
            sort: c.value,
          }))}
        />
      </Card>
    </div>
  )
}
