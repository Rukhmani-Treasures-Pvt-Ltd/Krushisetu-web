import { Eye, EyeOff, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import { contentTypes, deleteContent, setContentStatus } from '../../lib/content.js'
import { useDb } from '../../lib/db.js'
import { date } from '../../lib/format.js'
import { Pill, StatusBadge } from '../../ui/Badge.jsx'
import { ListPage } from '../../ui/ListPage.jsx'
import { Menu } from '../../ui/Overlay.jsx'

const live = (type) => (type === 'blogs' ? 'published' : 'active')
const off = (type) => (type === 'blogs' ? 'draft' : 'inactive')
const onLabel = (type) => (type === 'blogs' ? 'Publish' : 'Activate')
const offLabel = (type) => (type === 'blogs' ? 'Unpublish' : 'Deactivate')

// One list screen for blogs and FAQs.
export default function ContentList({ type }) {
  const db = useDb()
  const def = contentTypes[type]
  const rows = [...db[type]].reverse()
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
        x.status === live(type)
          ? { label: offLabel(type), icon: EyeOff, onClick: () => setContentStatus(type, [x.id], off(type)) }
          : { label: onLabel(type), icon: Eye, onClick: () => setContentStatus(type, [x.id], live(type)) },
        { label: 'Delete', icon: Trash2, danger: true, onClick: () => deleteContent(type, [x.id]) },
      ]}
    />
  )

  const thumb = (x) => (
    <span className="flex items-center gap-3">
      {x.image ? <img src={x.image} alt="" className="h-10 w-16 shrink-0 rounded-md object-cover" /> : <span className="h-10 w-16 shrink-0 rounded-md bg-gray-100" />}
      {title(x)}
    </span>
  )

  const specific = {
    blogs: [
      { key: 'title', label: 'Title', render: thumb, sort: (x) => x.title, csv: (x) => x.title },
      { key: 'category', label: 'Category', render: (x) => <Pill tone="green">{x.category}</Pill>, sort: (x) => x.category, csv: (x) => x.category },
      { key: 'author', label: 'Author', render: (x) => x.author },
      { key: 'published', label: 'Publish Date', render: (x) => (x.publishedAt ? date(x.publishedAt) : '—'), sort: (x) => x.publishedAt ?? '', csv: (x) => x.publishedAt },
    ],
    faqs: [
      { key: 'question', label: 'Question', render: (x) => <span className="block max-w-xl">{title(x)}<span className="block truncate text-xs text-gray-500">{x.answer}</span></span>, sort: (x) => x.question, csv: (x) => x.question },
      { key: 'category', label: 'Category', render: (x) => <Pill tone="blue">{x.category}</Pill>, sort: (x) => x.category, csv: (x) => x.category },
    ],
  }[type]

  const columns = [
    ...specific,
    { key: 'status', label: 'Status', render: (x) => <StatusBadge status={x.status} />, sort: (x) => x.status },
    { key: 'actions', label: 'Actions', render: menu, csv: false },
  ]

  const filters = [
    { key: 'status', label: 'Status', options: def.statuses, quick: true },
    { key: 'category', label: 'Category', options: def.categories, quick: true },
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
      searchPlaceholder={`Search ${def.label.toLowerCase()}…`}
      searchText={(x) => def.fields.filter((f) => ['text', 'textarea', 'slug'].includes(f.type)).map((f) => x[f.key] ?? '').join(' ')}
      filters={filters}
      bulkActions={[
        { label: onLabel(type), icon: Eye, onClick: (ids) => setContentStatus(type, ids, live(type)) },
        { label: offLabel(type), icon: EyeOff, onClick: (ids) => setContentStatus(type, ids, off(type)) },
        { label: 'Delete', icon: Trash2, variant: 'danger-outline', onClick: (ids) => deleteContent(type, ids) },
      ]}
    />
  )
}
