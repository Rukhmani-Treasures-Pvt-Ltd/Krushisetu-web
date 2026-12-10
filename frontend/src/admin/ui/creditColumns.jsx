import { dateTime, fmt, inr } from '../lib/format.js'
import { creditReasonLabels } from '../lib/live.js'
import { Pill } from './Badge.jsx'

// Table columns for contact credit history (a buyer's page and Transactions).
export const creditColumns = [
  { key: 'createdAt', label: 'Date', render: (e) => dateTime(e.createdAt), sort: (e) => e.createdAt },
  { key: 'reason', label: 'Type', render: (e) => creditReasonLabels[e.reason] ?? e.reason },
  {
    key: 'change', label: 'Change', align: 'right', sort: (e) => e.change,
    render: (e) => <span className={`font-semibold ${e.change > 0 ? 'text-green-700' : 'text-red-600'}`}>{e.change > 0 ? `+${e.change}` : e.change}</span>,
  },
  { key: 'balanceAfter', label: 'Balance', align: 'right', render: (e) => fmt(e.balanceAfter), sort: (e) => e.balanceAfter },
  {
    key: 'paid', label: 'Paid', align: 'right',
    render: (e) => (e.reason !== 'pack' ? '—' : e.testMode ? <Pill tone="amber">Test</Pill> : inr(e.amountPaid)),
  },
  {
    key: 'note', label: 'Details', className: 'max-w-72 truncate',
    render: (e) => (e.reason === 'pack' ? `${e.pack} pack` : e.note ? `${e.note}${e.createdBy ? ` (${e.createdBy})` : ''}` : '—'),
  },
]
