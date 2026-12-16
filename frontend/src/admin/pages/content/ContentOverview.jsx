import { CalendarClock, CheckCircle2, Eye, HelpCircle, Newspaper, Plus, ThumbsDown } from 'lucide-react'
import { Link } from 'react-router'
import { contentTypes, labelFor } from '../../lib/content.js'
import { date, fmt } from '../../lib/format.js'
import { useRows } from '../../lib/server.js'
import { Card, PageHeader } from '../../ui/basics.jsx'
import { StatusBadge } from '../../ui/Badge.jsx'
import { LoadError } from '../../ui/Live.jsx'
import { StatCard, StatGrid } from '../../ui/StatCard.jsx'

const icons = { blogs: Newspaper, faqs: HelpCircle }

// Content overview: blog and FAQ counts, what readers use, recent changes and shortcuts.
export default function ContentOverview() {
  const blogs = useRows(contentTypes.blogs.path)
  const faqs = useRows(contentTypes.faqs.path)
  const rows = { blogs: blogs.rows, faqs: faqs.rows }
  const count = (type, status) => rows[type].filter((x) => x.status === status).length
  const recent = Object.keys(contentTypes)
    .flatMap((type) => rows[type].map((x) => ({ type, id: x.id, title: x[contentTypes[type].titleKey], status: x.status, at: x.updatedAt, by: x.updatedBy })))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .slice(0, 8)
  const faqGroups = contentTypes.faqs.categories.map(([id, label]) => [id, label, rows.faqs.filter((f) => f.category === id).length]).filter(([, , n]) => n)
  const views = rows.blogs.reduce((sum, x) => sum + x.views, 0)
  const mostRead = [...rows.blogs].filter((x) => x.views).sort((a, b) => b.views - a.views).slice(0, 5)
  // FAQs readers found unhelpful: at least 3 votes and more "no" than "yes". These need rewriting.
  const unclear = rows.faqs.filter((f) => f.helpfulNo >= 3 && f.helpfulNo > f.helpfulYes).sort((a, b) => b.helpfulNo - a.helpfulNo).slice(0, 5)
  const failed = [blogs, faqs].find((r) => r.status === 'error')

  return (
    <div>
      <PageHeader title="Content Management" subtitle="Blog posts and FAQs that farmers and buyers read on KrushiSetu." crumbs={[['Dashboard', '/admin'], ['Content']]} />
      {failed && (
        <Card className="mb-5">
          <LoadError error={failed.error} onRetry={failed.reload} />
        </Card>
      )}
      <StatGrid className="mb-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Blog Posts" value={fmt(rows.blogs.length)} icon={Newspaper} tone="violet" hint={`${count('blogs', 'published')} published`} to="/admin/content/blogs" />
        <StatCard label="Drafts & Scheduled" value={fmt(count('blogs', 'draft') + count('blogs', 'scheduled'))} icon={CalendarClock} tone="amber" hint={`${count('blogs', 'scheduled')} scheduled`} to="/admin/content/blogs?status=draft" />
        <StatCard label="Blog Views" value={fmt(views)} icon={Eye} tone="blue" hint="one per reader per day" />
        <StatCard label="Active FAQs" value={fmt(count('faqs', 'active'))} icon={CheckCircle2} tone="green" hint={`${count('faqs', 'inactive')} hidden · ${faqGroups.length} categories`} to="/admin/content/faqs" />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Recently Updated" bodyClass="p-0">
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
                          {x.by ? ` · ${x.by}` : ''}
                        </span>
                      </span>
                      <StatusBadge status={x.status} />
                    </Link>
                  </li>
                )
              })}
              {!recent.length && <li className="px-5 py-4 text-sm text-gray-500">{blogs.status === 'loading' || faqs.status === 'loading' ? 'Loading…' : 'Nothing written yet.'}</li>}
            </ul>
          </Card>
          <Card title="Most Read Posts" bodyClass="p-0">
            <ul className="divide-y divide-gray-100">
              {mostRead.map((x) => (
                <li key={x.id}>
                  <Link to={`/admin/content/blogs/${x.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-gray-50">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-gray-900">{x.title}</span>
                      <span className="text-xs text-gray-500">{labelFor('blogs', x.category)}</span>
                    </span>
                    <span className="shrink-0 text-gray-600">{fmt(x.views)} {x.views === 1 ? 'view' : 'views'}</span>
                  </Link>
                </li>
              ))}
              {!mostRead.length && <li className="px-5 py-4 text-sm text-gray-500">No views yet.</li>}
            </ul>
          </Card>
        </div>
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
          <Card title="FAQs Readers Found Unclear" subtitle="3 or more votes, mostly “No”" bodyClass="p-0">
            <ul className="divide-y divide-gray-100">
              {unclear.map((f) => (
                <li key={f.id}>
                  <Link to={`/admin/content/faqs/${f.id}`} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-gray-50">
                    <ThumbsDown className="size-4 shrink-0 text-red-500" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate font-medium text-gray-900">{f.question}</span>
                    <span className="shrink-0 text-xs text-gray-500">
                      {f.helpfulNo} no · {f.helpfulYes} yes
                    </span>
                  </Link>
                </li>
              ))}
              {!unclear.length && <li className="px-5 py-4 text-sm text-gray-500">None. Readers find the answers helpful.</li>}
            </ul>
          </Card>
          <Card title="FAQs by Category" bodyClass="p-0">
            <ul className="divide-y divide-gray-100">
              {faqGroups.map(([id, label, n]) => (
                <li key={id}>
                  <Link to={`/admin/content/faqs?category=${id}`} className="flex items-center justify-between px-5 py-3 text-sm hover:bg-gray-50">
                    <span className="font-medium text-gray-900">{label}</span>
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
