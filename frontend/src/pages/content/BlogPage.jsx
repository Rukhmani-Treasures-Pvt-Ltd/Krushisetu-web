import { LoaderCircle, Newspaper } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { blogCategories, postDate, usePosts } from '../../lib/content.js'
import { useT } from '../../lib/i18n.js'
import { useLanguage } from '../../lib/language.js'

const box = 'rounded-[28px] bg-white shadow-sm ring-1 ring-card-line'

// /blog: published posts, newest first, by category. Guests can read it too.
function BlogPage() {
  const t = useT()
  const text = t.content.blog
  const [params, setParams] = useSearchParams()
  const category = blogCategories.includes(params.get('category')) ? params.get('category') : ''
  const { items, status, more, showMore, reload } = usePosts(category)

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8faf8]">
      <div className="mx-auto max-w-6xl px-4 py-8 md:py-12">
        <h1 className="text-3xl font-bold tracking-tight text-foreground md:text-4xl">{text.title}</h1>
        <p className="mt-2 max-w-2xl text-muted">{text.intro}</p>

        <div role="group" aria-label={text.title} className="mt-6 flex flex-wrap gap-2">
          {['', ...blogCategories].map((id) => (
            <button
              key={id || 'all'}
              type="button"
              aria-pressed={category === id}
              onClick={() => setParams(id ? { category: id } : {}, { replace: true, preventScrollReset: true })}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ring-1 transition ${category === id ? 'bg-primary text-white ring-primary' : 'bg-white text-muted ring-card-line hover:text-foreground'}`}
            >
              {id ? t.content.categories[id] : text.all}
            </button>
          ))}
        </div>

        <div className="mt-8">
          {items.length === 0 && status !== 'ready' ? (
            <div role="status" className={`${box} px-6 py-14 text-center text-muted`}>
              {status === 'error' ? (
                <>
                  <p>{t.content.loadError}</p>
                  <button type="button" onClick={reload} className="mt-4 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white">
                    {t.content.retry}
                  </button>
                </>
              ) : (
                <p className="flex items-center justify-center gap-2">
                  <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                  {t.content.loading}
                </p>
              )}
            </div>
          ) : items.length === 0 ? (
            <div className={`${box} px-6 py-14 text-center`}>
              <Newspaper className="mx-auto size-12 text-muted" strokeWidth={1.5} aria-hidden="true" />
              <p className="mt-4 text-xl font-medium text-foreground">{text.empty}</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{text.emptyText}</p>
            </div>
          ) : (
            <>
              <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((post) => (
                  <li key={post.id}>
                    <PostCard t={t} post={post} />
                  </li>
                ))}
              </ul>
              {more && (
                <div className="mt-8 text-center">
                  <button type="button" onClick={showMore} className="rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-primary shadow-sm ring-1 ring-card-line hover:bg-primary-soft/40">
                    {t.content.loadMore}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  )
}

export function PostCard({ t, post }) {
  const language = useLanguage()
  return (
    <Link to={`/blog/${post.slug}`} className="group flex h-full flex-col overflow-hidden rounded-[28px] bg-white shadow-sm ring-1 ring-card-line transition hover:-translate-y-0.5 hover:shadow-md">
      {post.cover ? (
        <img src={post.cover} alt="" loading="lazy" className="aspect-video w-full object-cover" />
      ) : (
        <div className="grid aspect-video place-items-center bg-primary-soft text-primary" aria-hidden="true">
          <Newspaper className="size-10" strokeWidth={1.5} />
        </div>
      )}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary">{t.content.categories[post.category]}</span>
          {post.language !== language && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600">{t.content.languages[post.language]}</span>}
        </div>
        <h2 className="mt-3 text-lg leading-snug font-semibold break-words text-foreground group-hover:text-primary">{post.title}</h2>
        {post.excerpt && <p className="mt-2 line-clamp-3 text-sm text-muted">{post.excerpt}</p>}
        <p className="mt-auto pt-4 text-xs text-muted">
          {postDate(post.publishDate, t.locale)} · {t.content.blog.readMinutes(post.readMinutes)}
        </p>
      </div>
    </Link>
  )
}

export default BlogPage
