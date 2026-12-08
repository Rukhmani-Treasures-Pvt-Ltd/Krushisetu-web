import { useState } from 'react'
import { Banknote, CalendarClock, Download, Eye, Landmark, Percent } from 'lucide-react'
import { downloadCsv } from '../../lib/csv.js'
import { useDb } from '../../lib/db.js'
import { date, dateTime, fmt, inr, inrShort } from '../../lib/format.js'
import { settlements } from '../../lib/txnActions.js'
import { Button, Card, PageHeader } from '../../ui/basics.jsx'
import { StatusBadge } from '../../ui/Badge.jsx'
import { IdLink } from '../../ui/cells.jsx'
import { DataTable } from '../../ui/DataTable.jsx'
import { Modal } from '../../ui/Overlay.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'

// Weekly gateway payouts to the company bank account (TR06).
export default function Settlements() {
  const db = useDb()
  const [now] = useState(() => Date.now())
  const [open, setOpen] = useState(null)
  const rows = settlements(db, 12, now)
  const settled = rows.filter((s) => s.status === 'settled')
  const upcoming = rows.filter((s) => s.status !== 'settled')
  const sum = (list, key) => list.reduce((a, s) => a + s[key], 0)

  const exportRows = () =>
    downloadCsv(
      'settlements',
      [
        { label: 'Settlement ID', value: (s) => s.id },
        { label: 'Period', value: (s) => `${date(s.from)} - ${date(s.to)}` },
        { label: 'Payments', value: (s) => s.count },
        { label: 'Gross (₹)', value: (s) => s.gross },
        { label: 'Refunds (₹)', value: (s) => s.refunds },
        { label: 'Gateway Fee (₹)', value: (s) => s.fee },
        { label: 'GST on Fee (₹)', value: (s) => s.gst },
        { label: 'Net Payout (₹)', value: (s) => s.net },
        { label: 'Payout Date', value: (s) => date(s.payoutOn) },
        { label: 'UTR', value: (s) => s.utr },
        { label: 'Status', value: (s) => s.status },
      ],
      rows,
    )

  return (
    <div>
      <PageHeader
        title="Settlements"
        subtitle={`Gateway payouts to ${db.settings.payout.account}, every week (${db.settings.payout.cycle.toLowerCase()} cycle).`}
        crumbs={[['Dashboard', '/admin'], ['Transactions', '/admin/transactions'], ['Settlements']]}
        actions={
          <Button variant="secondary" icon={Download} onClick={exportRows}>
            Export
          </Button>
        }
      />
      <StatGrid className="mb-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Settled (12 weeks)" value={inrShort(sum(settled, 'net'))} icon={Landmark} hint={`${settled.length} payouts`} />
        <StatCard label="Upcoming Payout" value={inrShort(sum(upcoming, 'net'))} icon={CalendarClock} tone="amber" hint={upcoming[0] ? `on ${date(upcoming.at(-1).payoutOn)}` : 'nothing due'} />
        <StatCard label="Gross Collected" value={inrShort(sum(rows, 'gross'))} icon={Banknote} tone="blue" />
        <StatCard label="Gateway Fees + GST" value={inr(sum(rows, 'fee') + sum(rows, 'gst'))} icon={Percent} tone="red" hint="2% fee, 18% GST on fee" />
      </StatGrid>
      <Card bodyClass="pt-1">
        <DataTable
          noun="settlements"
          rows={rows}
          columns={[
            { key: 'period', label: 'Settlement / Period', render: (s) => <span className="block leading-tight"><span className="font-mono text-xs font-semibold">{s.id}</span><span className="block text-xs text-gray-500">{date(s.from)} – {date(s.to)}</span></span>, sort: (s) => s.from },
            { key: 'count', label: 'Payments', render: (s) => fmt(s.count), sort: (s) => s.count, align: 'right' },
            { key: 'gross', label: 'Gross', render: (s) => inr(s.gross), sort: (s) => s.gross, align: 'right' },
            { key: 'refunds', label: 'Refunds', render: (s) => (s.refunds ? `− ${inr(s.refunds)}` : '—'), align: 'right' },
            { key: 'fee', label: 'Fee + GST', render: (s) => `− ${inr(s.fee + s.gst)}`, align: 'right' },
            { key: 'net', label: 'Net Payout', render: (s) => <strong>{inr(s.net)}</strong>, sort: (s) => s.net, align: 'right' },
            { key: 'payout', label: 'Payout / UTR', render: (s) => <span className="block leading-tight">{date(s.payoutOn)}{s.utr && <span className="block font-mono text-[11px] text-gray-500">{s.utr}</span>}</span>, sort: (s) => s.payoutOn },
            { key: 'status', label: 'Status', render: (s) => <StatusBadge status={s.status} /> },
            {
              key: 'view', label: '', render: (s) => (
                <Button size="sm" variant="ghost" icon={Eye} onClick={() => setOpen(s)}>
                  View
                </Button>
              ),
            },
          ]}
        />
      </Card>
      {open && (
        <Modal open onClose={() => setOpen(null)} size="max-w-3xl" title={`${open.id} · ${date(open.from)} – ${date(open.to)}`}>
          <p className="mb-3 text-sm text-gray-600">
            {fmt(open.count)} payments · net payout <strong className="text-gray-900">{inr(open.net)}</strong>
          </p>
          <DataTable
            noun="payments"
            rows={open.txns}
            pageSizes={[8]}
            columns={[
              { key: 'id', label: 'Transaction', render: (t) => <IdLink to={`/admin/transactions/${t.id}`}>{t.id}</IdLink> },
              { key: 'date', label: 'Date', render: (t) => dateTime(t.createdAt) },
              { key: 'method', label: 'Method', render: (t) => t.method },
              { key: 'amount', label: 'Amount', render: (t) => inr(t.amount), align: 'right' },
              { key: 'status', label: 'Status', render: (t) => <StatusBadge status={t.status} /> },
            ]}
          />
        </Modal>
      )}
    </div>
  )
}
