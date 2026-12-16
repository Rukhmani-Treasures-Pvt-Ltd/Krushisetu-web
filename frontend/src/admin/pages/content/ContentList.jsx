import { ExternalLink, Eye, EyeOff, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import { contentTypes, deleteContent, labelFor, languageOptions, setContentStatus } from '../../lib/content.js'
import { date, fmt, percent } from '../../lib/format.js'
import { useRows } from '../../lib/server.js'
import { Pill, StatusBadge } from '../../ui/Badge.jsx'
import { MoreNote } from '../../ui/Live.jsx'
import { ListPage } from '../../ui/ListPage.jsx'
import { Menu } from '../../ui/Overlay.jsx'
import { tableEmpty } from '../../ui/tableEmpty.jsx'

const onLabel = (type) => (type === 'blogs' ? 'Publish' : 'Activate')
const offLabel = (type) => (type === 'blogs' ? 'Unpublish' : 'Deactivate')
const languageName = Object.fromEntries(languageOptions)

// One list screen for blogs and FAQs.
export default function ContentList({ type }) {
  const def = contentTypes[type]
  const result = useRows(def.path)
  const { rows } = result
  const pick = (ids) => rows.filter((x) => ids.includes(x.id))
  const editLink = (x) => `/admin/content/${type}/${x.id}`
  const title = (x) => (
    <Link to={editLink(x)} className="font-semibold whitespace-normal text-gray-900 hover:text-green-700 hover:underline">
      {x[def.titleKey]}
    </Link>
  )

  const menu = (x) => (
    <Menu
      label={`Actions for ${x[def.titleKey]}`}
      trigger={<MoreHorizontal className="size-4" aria-hidden="true" />}
      items={[
        { label: 'Edit', icon: Pencil, to: editLink(x) },
        ...(x.status === def.live ? [{ label: 'View on Website', icon: ExternalLink, to: def.publicPath(x) }] : []),
        x.status === def.live || x.status === 'scheduled'
          ? { label: offLabel(type), icon: EyeOff, onClick: () => setContentStatus(type, [x.id], def.off) }
          : { label: onLabel(type), icon: Eye, onClick: () => setContentStatus(type, [x.id], def.live) },
        { label: 'Delete', icon: Trash2, danger: true, onClick: () => deleteContent(type, [x]) },
      ]}
    />
  )

  const thumb = (x) => (
    <span className="flex items-center gap-3">
      {x.image ? <img src={x.image} alt="" className="h-10 w-16 shrink-0 rounded-md object-cover" /> : <span className="h-10 w-16 shrink-0 rounded-md bg-gray-100" />}
      <span className="min-w-0">
        {title(x)}
        {x.author && <span className="block text-xs text-gray-500">{x.author}</span>}
      </span>
    </span>
  )
  const languages = (x) => ['EN', x.questionHi && 'HI', x.questionMr && 'MR'].filter(Boolean)
  const votes = (x) => x.helpfulYes + x.helpfulNo

  const specific = {
    blogs: [
      { key: 'title', label: 'Title', render: thumb, sort: (x) => x.title.toLowerCase(), csv: (x) => x.title },
      { key: 'category', label: 'Category', render: (x) => <Pill tone="green">{labelFor(type, x.category)}</Pill>, sort: (x) => x.category, csv: (x) => labelFor(type, x.category) },
      { key: 'language', label: 'Language', render: (x) => languageName[x.language], sort: (x) => x.language, csv: (x) => languageName[x.language] },
      { key: 'views', label: 'Views', align: 'right', render: (x) => fmt(x.views), sort: (x) => x.views },
      { key: 'published', label: 'Publish Date', render: (x) => (x.publishedAt ? date(x.publishedAt) : '—'), sort: (x) => x.publishedAt ?? '', csv: (x) => x.publishedAt ?? '' },
    ],
    faqs: [
      {
        key: 'question', label: 'Question', sort: (x) => x.question.toLowerCase(), csv: (x) => x.question,
        render: (x) => (
          <span className="block max-w-xl">
            {title(x)}
            <span className="block truncate text-xs text-gray-500">{x.answer}</span>
          </span>
        ),
      },
      { key: 'category', label: 'Category', render: (x) => <Pill tone="blue">{labelFor(type, x.category)}</Pill>, sort: (x) => x.category, csv: (x) => labelFor(type, x.category) },
      { key: 'languages', label: 'Languages', render: (x) => languages(x).join(' · '), csv: (x) => languages(x).join(' ') },
      { key: 'position', label: 'Order', align: 'right', render: (x) => x.position, sort: (x) => x.position },
      {
        key: 'helpful', label: 'Helpful', align: 'right', sort: (x) => (votes(x) ? x.helpfulYes / votes(x) : -1),
        csv: (x) => `${x.helpfulYes} yes / ${x.helpfulNo} no`,
        render: (x) => (votes(x) ? <span title={`${x.helpfulYes} yes, ${x.helpfulNo} no`}>{percent(x.helpfulYes, votes(x), 0)} of {fmt(votes(x))}</span> : <span className="text-gray-400">No votes</span>),
      },
    ],
  }[type]

  const columns = [
    ...specific,
    { key: 'status', label: 'Status', render: (x) => <StatusBadge status={x.status} />, sort: (x) => x.status },
    { key: 'updated', label: 'Updated', render: (x) => date(x.updatedAt), sort: (x) => x.updatedAt, csv: (x) => x.updatedAt },
    { key: 'actions', label: 'Actions', render: menu, csv: false },
  ]

  const filters = [
    { key: 'status', label: 'Status', options: def.statuses, quick: true },
    { key: 'category', label: 'Category', options: def.categories, quick: true },
    ...(type === 'blogs' ? [{ key: 'language', label: 'Language', options: languageOptions, quick: true }] : []),
  ]

  return (
    <ListPage
      title={def.label}
      subtitle={def.description}
      crumbs={[['Dashboard', '/admin'], ['Content', '/admin/content'], [def.label]]}
      addTo={`/admin/content/${type}/new`}
      addLabel={`Add ${def.one}`}
      noun={def.label.toLowerCase()}
      exportName={`content-${type}`}
      rows={rows}
      columns={columns}
      initialSort={type === 'blogs' ? { key: 'updated', dir: 'desc' } : undefined}
      empty={tableEmpty(result, def.label.toLowerCase())}
      before={<MoreNote more={result.more} />}
      searchPlaceholder={`Search ${def.label.toLowerCase()}…`}
      searchText={(x) => def.fields.filter((f) => ['text', 'textarea', 'slug'].includes(f.type)).map((f) => x[f.key] ?? '').join(' ')}
      filters={filters}
      bulkActions={[
        { label: onLabel(type), icon: Eye, onClick: (ids) => setContentStatus(type, ids, def.live) },
        { label: offLabel(type), icon: EyeOff, onClick: (ids) => setContentStatus(type, ids, def.off) },
        { label: 'Delete', icon: Trash2, variant: 'danger-outline', onClick: (ids) => deleteContent(type, pick(ids)) },
      ]}
    />
  )
}
