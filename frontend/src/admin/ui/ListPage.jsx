import { useState } from 'react'
import { Download, Plus, RotateCcw, SlidersHorizontal, X } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { downloadCsv } from '../lib/csv.js'
import { inRange, rangeLabels } from '../lib/derive.js'
import { fmt } from '../lib/format.js'
import { toast } from '../lib/toast.js'
import { Button, Card, LinkButton, PageHeader } from './basics.jsx'
import { DataTable } from './DataTable.jsx'
import { Checkbox, Field, SearchInput, Select } from './Form.jsx'
import { Tabs } from './Tabs.jsx'

const matches = (filter, row, value) => (filter.match ? filter.match(row, value) : String(row[filter.key]) === value)

/**
 * A complete list screen: header, stats, tabs, search, quick filters, an advanced
 * filter panel, bulk actions, CSV export and a paged table. Filters live in the URL.
 *
 * filters: [{ key, label, options, quick?, match?(row, value) }]
 * tabs: [{ id, label, match?(row) }]
 * checks: [{ key, label, match(row) }]   (advanced panel check boxes)
 */
export function ListPage({
  title, subtitle, crumbs, actions, addTo, addLabel, stats, tabs, tabVariant = 'pill', rows, columns, noun = 'records',
  searchText, searchPlaceholder = 'Search…', filters = [], checks = [], dateField, bulkActions, exportName, exportColumns,
  filtersOpen = false, initialSort, before, numbered, empty,
}) {
  const [params, setParams] = useSearchParams()
  const [selected, setSelected] = useState(() => new Set())
  const get = (key) => params.get(key) ?? ''
  const showPanel = filtersOpen || get('filters') === '1'
  const setMany = (values) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        for (const [key, value] of Object.entries(values)) {
          if (value) next.set(key, value)
          else next.delete(key)
        }
        return next
      },
      { replace: true, preventScrollReset: true },
    )

  const tab = tabs ? get('tab') || tabs[0].id : null
  const tabDef = tabs?.find((t) => t.id === tab)
  const inTab = tabDef?.match ? rows.filter(tabDef.match) : rows
  const query = get('q').trim().toLowerCase()
  const range = get('range')
  const filtered = inTab.filter((row) => {
    if (query && !searchText(row).toLowerCase().includes(query)) return false
    for (const filter of filters) {
      const value = get(filter.key)
      if (value && !matches(filter, row, value)) return false
    }
    for (const check of checks) if (get(check.key) && !check.match(row)) return false
    if (dateField && range && !inRange(row[dateField], range)) return false
    return true
  })
  const quick = filters.filter((f) => f.quick)
  const advanced = filters.filter((f) => !f.quick)
  const activeCount = advanced.filter((f) => get(f.key)).length + checks.filter((c) => get(c.key)).length + (range ? 1 : 0)
  const anyFilter = query || activeCount || quick.some((f) => get(f.key))
  const resetAll = () => setMany(Object.fromEntries([...filters, ...checks, { key: 'q' }, { key: 'range' }].map((f) => [f.key, ''])))
  const chosen = [...selected].filter((id) => filtered.some((row) => row.id === id))

  function exportRows() {
    const cols = exportColumns ?? columns.filter((c) => c.csv !== false).map((c) => ({ label: c.label, value: c.csv ?? ((row) => row[c.key]) }))
    downloadCsv(exportName ?? noun, cols, filtered)
    toast(`Exported ${fmt(filtered.length)} ${noun}`)
  }

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={subtitle}
        crumbs={crumbs}
        actions={
          <>
            {actions}
            {exportName !== false && (
              <Button variant="secondary" icon={Download} onClick={exportRows}>
                Export
              </Button>
            )}
            {addTo && (
              <LinkButton to={addTo} icon={Plus}>
                {addLabel}
              </LinkButton>
            )}
          </>
        }
      />
      {stats}
      {before}
      {tabs && (
        <Tabs
          className="mb-4"
          variant={tabVariant}
          label={`${title} views`}
          value={tab}
          onChange={(id) => {
            setMany({ tab: id === tabs[0].id ? '' : id })
            setSelected(new Set())
          }}
          tabs={tabs.map((t) => ({ ...t, count: t.match ? rows.filter(t.match).length : rows.length }))}
        />
      )}
      <Card bodyClass="">
        <div className="flex flex-wrap items-center gap-2 p-4">
          <SearchInput
            className="min-w-56 flex-1"
            label={`Search ${noun}`}
            placeholder={searchPlaceholder}
            value={get('q')}
            onChange={(e) => setMany({ q: e.target.value })}
          />
          {quick.map((filter) => (
            <Select
              key={filter.key}
              className="w-40"
              aria-label={filter.label}
              placeholder={filter.label}
              options={filter.options}
              value={get(filter.key)}
              onChange={(e) => setMany({ [filter.key]: e.target.value })}
            />
          ))}
          {(advanced.length > 0 || checks.length > 0 || dateField) && (
            <Button variant={showPanel ? 'outline' : 'secondary'} icon={SlidersHorizontal} onClick={() => setMany({ filters: showPanel ? '' : '1' })} aria-expanded={showPanel}>
              More Filters{activeCount ? ` (${activeCount})` : ''}
            </Button>
          )}
          {anyFilter ? (
            <Button variant="ghost" icon={X} onClick={resetAll}>
              Clear
            </Button>
          ) : null}
        </div>
        {showPanel && (
          <AdvancedFilters
            key={params.toString()}
            filters={advanced}
            checks={checks}
            dateField={dateField}
            get={get}
            onApply={(values) => setMany(values)}
            onReset={resetAll}
          />
        )}
        {bulkActions && chosen.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-green-100 bg-green-50 px-4 py-2.5">
            <p className="mr-2 text-sm font-semibold text-green-900">{chosen.length} selected</p>
            {bulkActions.map((action) => (
              <Button
                key={action.label}
                size="sm"
                variant={action.variant ?? 'secondary'}
                icon={action.icon}
                onClick={() => {
                  action.onClick(chosen)
                  setSelected(new Set())
                }}
              >
                {action.label}
              </Button>
            ))}
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear selection
            </Button>
          </div>
        )}
        <DataTable
          key={`${tab}|${query}|${filters.map((f) => get(f.key)).join('|')}|${range}`}
          columns={columns}
          rows={filtered}
          noun={noun}
          selectable={Boolean(bulkActions)}
          selected={selected}
          onSelect={setSelected}
          initialSort={initialSort}
          numbered={numbered}
          empty={empty}
          caption={title}
        />
      </Card>
    </div>
  )
}

// The "More Filters" panel: choices are applied together with the Apply button.
function AdvancedFilters({ filters, checks, dateField, get, onApply, onReset }) {
  const [draft, setDraft] = useState(() => Object.fromEntries([...filters, ...checks, { key: 'range' }].map((f) => [f.key, get(f.key)])))
  const set = (key, value) => setDraft((d) => ({ ...d, [key]: value }))
  return (
    <div className="border-t border-gray-100 bg-gray-50/70 p-4">
      {dateField && (
        <div className="mb-4">
          <p className="mb-1.5 text-xs font-semibold text-gray-700">Date Range</p>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Date range">
            {Object.entries({ '': 'Any time', ...rangeLabels }).map(([id, label]) =>
              id === 'all' ? null : (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={draft.range === id}
                  onClick={() => set('range', id)}
                  className={`h-8 rounded-lg border px-3 text-xs font-semibold transition ${draft.range === id ? 'border-green-700 bg-green-700 text-white' : 'border-gray-300 bg-white text-gray-700 hover:border-green-600'}`}
                >
                  {label}
                </button>
              ),
            )}
          </div>
        </div>
      )}
      {filters.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {filters.map((filter) => (
            <Field key={filter.key} label={filter.label}>
              {({ id }) => <Select id={id} placeholder="All" options={filter.options} value={draft[filter.key]} onChange={(e) => set(filter.key, e.target.value)} />}
            </Field>
          ))}
        </div>
      )}
      {checks.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-5">
          {checks.map((check) => (
            <Checkbox key={check.key} label={check.label} checked={Boolean(draft[check.key])} onChange={(e) => set(check.key, e.target.checked ? '1' : '')} />
          ))}
        </div>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" icon={RotateCcw} onClick={onReset}>
          Reset Filters
        </Button>
        <Button onClick={() => onApply(draft)}>Apply Filters</Button>
      </div>
    </div>
  )
}
