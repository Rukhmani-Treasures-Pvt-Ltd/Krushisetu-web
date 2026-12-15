import { CalendarDays, CheckCircle2, Search, SearchX } from 'lucide-react'
import { dateTime, fmt, inRange } from '../../lib/format.js'
import { useRows } from '../../lib/server.js'
import { Pill } from '../../ui/Badge.jsx'
import { MoreNote } from '../../ui/Live.jsx'
import { ListPage } from '../../ui/ListPage.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'
import { tableEmpty } from '../../ui/tableEmpty.jsx'

const crops = (gap) => gap.items.map((item) => item.charAt(0).toUpperCase() + item.slice(1)).join(', ')
// listed: its crop is on sale now · unlisted: still nobody selling it · unknown: no crop recognised in the words
const state = (gap) => (gap.nowListed == null ? 'unknown' : gap.nowListed > 0 ? 'listed' : 'unlisted')
const stateOptions = [['unlisted', 'Still not listed'], ['listed', 'Listed now'], ['unknown', 'Crop not recognised']]

function NowListed({ gap }) {
  if (gap.nowListed == null) return <span className="text-gray-500">—</span>
  if (gap.nowListed === 0)
    return (
      <Pill tone="red">
        <SearchX className="size-3" aria-hidden="true" /> Not listed yet
      </Pill>
    )
  return (
    <Pill tone="green">
      <CheckCircle2 className="size-3" aria-hidden="true" /> {fmt(gap.nowListed)} listed now
    </Pill>
  )
}

// Algorithm 8: searches that no active listing matched - crops buyers want that nobody is selling.
// Counted once per buyer (or visitor) per 10 minutes; "Now listed" shows whether the gap has closed.
export default function SearchGapsList() {
  const result = useRows('/admin/search-gaps/')
  const rows = result.rows.map((gap) => ({ ...gap, state: state(gap) }))
  const total = rows.reduce((sum, gap) => sum + gap.searches, 0)

  return (
    <ListPage
      title="Searched, Not Listed"
      subtitle="What buyers searched for when no listing matched. Each search counts once per buyer per 10 minutes. Ask farmers to list these crops."
      crumbs={[['Dashboard', '/admin'], ['Searched, Not Listed']]}
      noun="searches"
      exportName="searched-not-listed"
      rows={rows}
      dateField="lastSearchedAt"
      initialSort={{ key: 'searches', dir: 'desc' }}
      empty={tableEmpty(result, 'searches')}
      before={<MoreNote more={result.more} />}
      stats={
        <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Different Searches" value={fmt(rows.length)} icon={Search} tone="violet" />
          <StatCard label="Times Searched" value={fmt(total)} icon={SearchX} tone="amber" />
          <StatCard label="Searched in Last 7 Days" value={fmt(rows.filter((g) => inRange(g.lastSearchedAt, '7d')).length)} icon={CalendarDays} tone="teal" to="?range=7d&filters=1" />
          <StatCard label="Still Not Listed" value={fmt(rows.filter((g) => g.state === 'unlisted').length)} icon={SearchX} tone="red" to="?state=unlisted" />
        </StatGrid>
      }
      searchPlaceholder="Search words or crop…"
      searchText={(g) => `${g.text} ${crops(g)}`}
      filters={[{ key: 'state', label: 'Now', options: stateOptions, quick: true }]}
      exportColumns={[
        { label: 'Searched for', value: (g) => g.text },
        { label: 'Crops', value: crops },
        { label: 'Times searched', value: (g) => g.searches },
        { label: 'Listed now', value: (g) => (g.nowListed == null ? '' : g.nowListed) },
        { label: 'First searched', value: (g) => dateTime(g.firstSearchedAt) },
        { label: 'Last searched', value: (g) => dateTime(g.lastSearchedAt) },
      ]}
      columns={[
        { key: 'text', label: 'Searched For', render: (g) => <span className="font-medium text-gray-900">{g.text}</span>, sort: (g) => g.text },
        { key: 'crops', label: 'Crop', render: (g) => crops(g) || <span className="text-gray-500">—</span>, sort: crops },
        { key: 'searches', label: 'Times Searched', render: (g) => fmt(g.searches), sort: (g) => g.searches },
        { key: 'nowListed', label: 'Now', render: (g) => <NowListed gap={g} />, sort: (g) => g.nowListed ?? -1 },
        { key: 'lastSearchedAt', label: 'Last Searched', render: (g) => dateTime(g.lastSearchedAt), sort: (g) => g.lastSearchedAt },
        { key: 'firstSearchedAt', label: 'First Searched', render: (g) => dateTime(g.firstSearchedAt), sort: (g) => g.firstSearchedAt },
      ]}
    />
  )
}
