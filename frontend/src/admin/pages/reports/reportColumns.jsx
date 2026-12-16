import { Link } from 'react-router'
import { inr } from '../../lib/format.js'

// Table columns for report rows: the first links to the record, money is shown in rupees.
export function reportColumns(source, columns) {
  return columns.map((c, i) => ({
    key: c.id,
    label: c.label,
    render: i === 0 && c.id === 'id'
      ? (row) => <Link className="font-mono text-xs font-semibold text-green-800 hover:underline" to={source.link(row)}>{c.value(row)}</Link>
      : c.money ? (row) => (row[c.id] === null || row[c.id] === undefined ? '—' : inr(c.value(row))) : c.value,
    align: c.money || c.number ? 'right' : undefined,
    sort: c.sort ?? c.value,
  }))
}

export const csvColumns = (columns) => columns.map((c) => ({ label: c.label, value: c.value }))
