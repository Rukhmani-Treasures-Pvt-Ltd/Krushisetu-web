import { CalendarClock, CheckCircle2, HelpCircle, Newspaper, Plus } from 'lucide-react'
import { Link } from 'react-router'
import { contentTypes } from '../../lib/content.js'
import { useDb } from '../../lib/db.js'
import { date } from '../../lib/format.js'
import { Card, PageHeader } from '../../ui/basics.jsx'
import { StatusBadge } from '../../ui/Badge.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'

const icons = { blogs: Newspaper, faqs: HelpCircle }

// Content overview (CM01): blog and FAQ counts, recent changes and shortcuts.
export default function ContentOverview() {
  const db = useDb()
  const count = (type, status) => db[type].filter((x) => x.status === status).length
  const recent = Object.keys(contentTypes)
    .flatMap((type) =>
      db[type]
        .filter((x) => x.updatedAt || x.publishedAt)
        .map((x) => ({ type, id: x.id, title: x[contentTypes[type].titleKey], status: x.status, at: x.updatedAt || x.publishedAt })),
    )
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .slice(0, 8)
  const faqGroups = contentTypes.faqs.categories.map((c) => [c, db.faqs.filter((f) => f.category === c).length]).filter(([, n]) => n)

  return (
    <div>
      <PageHeader title="Content Management" subtitle="Blog posts and FAQs that users read on KrushiSetu." crumbs={[['Dashboard', '/admin'], ['Content']]} />
      <StatGrid className="mb-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Blog Posts" value={db.blogs.length} icon={Newspaper} tone="violet" hint={`${count('blogs', 'published')} published`} to="/admin/content/blogs" />
        <StatCard label="Drafts & Scheduled" value={count('blogs', 'draft') + count('blogs', 'scheduled')} icon={CalendarClock} tone="amber" hint={`${count('blogs', 'scheduled')} scheduled`} to="/admin/content/blogs" />
        <StatCard label="FAQs" value={db.faqs.length} icon={HelpCircle} tone="teal" hint={`${faqGroups.length} categories`} to="/admin/content/faqs" />
        <StatCard label="Active FAQs" value={count('faqs', 'active')} icon={CheckCircle2} tone="green" hint={`${count('faqs', 'inactive')} hidden`} to="/admin/content/faqs" />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Recently Updated" className="lg:col-span-2" bodyClass="p-0">
          <ul className="divide-y divide-gray-100">
            {recent.map((x) => {
              const Icon = icons[x.type]
              return (
                <li key={`${x.type}-${x.id}`}>
                  <Link to={`/admin/content/${x.type}/${x.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-gray-50">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-gray-100 text-gray-600">
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-gray-900">{x.title}</span>
                      <span className="text-xs text-gray-500">
                        {contentTypes[x.type].one} · {date(x.at)}
                      </span>
                    </span>
                    <StatusBadge status={x.status} />
                  </Link>
                </li>
              )
            })}
            {!recent.length && <li className="px-5 py-4 text-sm text-gray-500">Nothing updated yet.</li>}
          </ul>
        </Card>
        <div className="space-y-4">
          <Card title="Quick Actions" bodyClass="grid grid-cols-2 gap-2 p-4">
            {[
              ['Write Blog', '/admin/content/blogs/new', Newspaper],
              ['Add FAQ', '/admin/content/faqs/new', HelpCircle],
            ].map(([label, to, Icon]) => (
              <Link key={to} to={to} className="flex flex-col items-center gap-1.5 rounded-xl border border-gray-200 p-3 text-center text-sm font-medium text-gray-800 hover:border-green-600 hover:text-green-800">
                <span className="relative">
                  <Icon className="size-5 text-green-700" aria-hidden="true" />
                  <Plus className="absolute -right-2 -bottom-1 size-3 rounded-full bg-white text-green-700" aria-hidden="true" />
                </span>
                {label}
              </Link>
            ))}
          </Card>
          <Card title="FAQs by Category" bodyClass="p-0">
            <ul className="divide-y divide-gray-100">
              {faqGroups.map(([category, n]) => (
                <li key={category}>
                  <Link to={`/admin/content/faqs?category=${encodeURIComponent(category)}`} className="flex items-center justify-between px-5 py-3 text-sm hover:bg-gray-50">
                    <span className="font-medium text-gray-900">{category}</span>
                    <span className="text-gray-500">{n}</span>
                  </Link>
                </li>
              ))}
              {!faqGroups.length && <li className="px-5 py-4 text-sm text-gray-500">No FAQs yet.</li>}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  )
}
