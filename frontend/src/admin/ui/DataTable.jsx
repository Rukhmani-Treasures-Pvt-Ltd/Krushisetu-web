import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown } from 'lucide-react'
import { fmt } from '../lib/format.js'
import { Empty } from './basics.jsx'

// columns: [{ key, label, render(row, index), sort?(row), align?, className? }]
export function DataTable({
  columns, rows, rowKey = 'id', noun = 'records', selectable = false, selected, onSelect, pageSizes = [10, 25, 50],
  empty, numbered = false, initialSort, caption,
}) {
  const [page, setPage] = useState(1)
  const [size, setSize] = useState(pageSizes[0])
  const [sort, setSort] = useState(initialSort ?? null) // { key, dir }

  let sorted = rows
  const sortColumn = sort && columns.find((c) => c.key === sort.key)
  if (sortColumn?.sort) {
    sorted = [...rows].sort((a, b) => {
      const x = sortColumn.sort(a)
      const y = sortColumn.sort(b)
      const result = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))
      return sort.dir === 'asc' ? result : -result
    })
  }
  const pages = Math.max(1, Math.ceil(sorted.length / size))
  const current = Math.min(page, pages)
  const visible = sorted.slice((current - 1) * size, current * size)
  const from = sorted.length ? (current - 1) * size + 1 : 0
  const allOnPage = visible.length > 0 && visible.every((row) => selected?.has(row[rowKey]))

  function toggleAll() {
    const next = new Set(selected)
    for (const row of visible) {
      if (allOnPage) next.delete(row[rowKey])
      else next.add(row[rowKey])
    }
    onSelect(next)
  }
  function toggle(id) {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    onSelect(next)
  }

  return (
    <div className="min-w-0">
      <div className="overflow-x-auto">
        <table className="w-full min-w-max text-left text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr className="border-y border-gray-200 bg-gray-50 text-xs font-semibold text-gray-600">
              {selectable && (
                <th scope="col" className="w-10 px-4 py-3">
                  <input type="checkbox" aria-label="Select all on this page" checked={allOnPage} onChange={toggleAll} className="size-4 accent-green-700" />
                </th>
              )}
              {numbered && (
                <th scope="col" className="w-10 px-4 py-3">
                  #
                </th>
              )}
              {columns.map((column) => {
                const active = sort?.key === column.key
                return (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={`px-4 py-3 whitespace-nowrap ${column.align === 'right' ? 'text-right' : ''}`}
                  >
                    {column.sort ? (
                      <button
                        type="button"
                        onClick={() => setSort({ key: column.key, dir: active && sort.dir === 'desc' ? 'asc' : 'desc' })}
                        className="inline-flex items-center gap-1 hover:text-gray-900"
                      >
                        {column.label}
                        {active ? (
                          sort.dir === 'asc' ? <ArrowUp className="size-3" aria-hidden="true" /> : <ArrowDown className="size-3" aria-hidden="true" />
                        ) : (
                          <ChevronsUpDown className="size-3 opacity-40" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      column.label
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, i) => {
              const id = row[rowKey]
              return (
                <tr key={id} className={`border-b border-gray-100 transition last:border-0 hover:bg-gray-50/80 ${selected?.has(id) ? 'bg-green-50/60' : ''}`}>
                  {selectable && (
                    <td className="px-4 py-3">
                      <input type="checkbox" aria-label={`Select ${id}`} checked={selected.has(id)} onChange={() => toggle(id)} className="size-4 accent-green-700" />
                    </td>
                  )}
                  {numbered && <td className="px-4 py-3 text-gray-500">{from + i}</td>}
                  {columns.map((column) => (
                    <td key={column.key} className={`px-4 py-3 whitespace-nowrap text-gray-700 ${column.align === 'right' ? 'text-right tabular-nums' : ''} ${column.className ?? ''}`}>
                      {column.render ? column.render(row, i) : row[column.key]}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && (empty ?? <Empty title={`No ${noun} found`} text="Try changing the filters or search." />)}
      {rows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 px-4 py-3 text-sm text-gray-600">
          <p>
            Showing {fmt(from)} to {fmt(from + visible.length - 1)} of {fmt(sorted.length)} {noun}
          </p>
          <div className="flex items-center gap-2">
            <PageButtons page={current} pages={pages} onChange={setPage} />
            <label className="flex items-center gap-1.5">
              <span className="sr-only">Rows per page</span>
              <select
                value={size}
                onChange={(e) => {
                  setSize(Number(e.target.value))
                  setPage(1)
                }}
                className="h-8 rounded-lg border border-gray-300 bg-white px-2 text-sm"
              >
                {pageSizes.map((n) => (
                  <option key={n} value={n}>
                    {n} / page
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}
    </div>
  )
}

function PageButtons({ page, pages, onChange }) {
  // 1 … 4 5 6 … 20
  const list = []
  for (let p = 1; p <= pages; p++) {
    if (p === 1 || p === pages || Math.abs(p - page) <= 1) list.push(p)
    else if (list.at(-1) !== '…') list.push('…')
  }
  const btn = 'grid h-8 min-w-8 place-items-center rounded-lg px-2 text-sm transition'
  return (
    <nav aria-label="Pages" className="flex items-center gap-1">
      <button type="button" className={`${btn} hover:bg-gray-100 disabled:opacity-40`} disabled={page === 1} onClick={() => onChange(page - 1)} aria-label="Previous page">
        <ChevronLeft className="size-4" aria-hidden="true" />
      </button>
      {list.map((p, i) =>
        p === '…' ? (
          <span key={`gap${i}`} className="px-1 text-gray-400">
            …
          </span>
        ) : (
          <button
            key={p}
            type="button"
            aria-current={p === page ? 'page' : undefined}
            onClick={() => onChange(p)}
            className={`${btn} ${p === page ? 'bg-green-700 font-semibold text-white' : 'hover:bg-gray-100'}`}
          >
            {p}
          </button>
        ),
      )}
      <button type="button" className={`${btn} hover:bg-gray-100 disabled:opacity-40`} disabled={page === pages} onClick={() => onChange(page + 1)} aria-label="Next page">
        <ChevronRight className="size-4" aria-hidden="true" />
      </button>
    </nav>
  )
}
