import { useEffect } from 'react'
import { LoaderCircle } from 'lucide-react'
import { useParams } from 'react-router'
import { Markdown } from '../../components/Markdown.jsx'
import { BackLink } from '../../components/RequirementParts.jsx'
import { postDate, usePublic } from '../../lib/content.js'
import { useT } from '../../lib/i18n.js'
import { PostCard } from './BlogPage.jsx'

// /blog/:slug: one post, and more from the same category.
function ArticlePage() {
  const { slug } = useParams()
  const t = useT()
  const text = t.content.blog
  const { status, data: post, error, reload } = usePublic(`/content/articles/${encodeURIComponent(slug)}/`)

  useEffect(() => {
    if (!post) return
    const before = document.title
    document.title = `${post.title} · KrushiSetu`
    return () => {
      document.title = before
    }
  }, [post])

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8faf8]">
      <div className="mx-auto max-w-3xl px-4 py-8 md:py-12">
        <BackLink to="/blog" label={text.back} />
        {status !== 'ready' ? (
          <div role={status === 'error' ? 'alert' : 'status'} className="mt-6 rounded-[28px] bg-white px-6 py-14 text-center text-muted shadow-sm ring-1 ring-card-line">
            {status === 'loading' ? (
              <p className="flex items-center justify-center gap-2">
                <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                {t.content.loading}
              </p>
            ) : error?.status === 404 ? (
              <p>{text.notFound}</p>
            ) : (
              <>
                <p>{t.content.loadError}</p>
                <button type="button" onClick={reload} className="mt-4 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white">
                  {t.content.retry}
                </button>
              </>
            )}
          </div>
        ) : (
          <>
            <article lang={post.language} className="mt-6">
              <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">{t.content.categories[post.category]}</span>
              <h1 className="mt-4 text-3xl leading-tight font-bold tracking-tight break-words text-foreground md:text-4xl">{post.title}</h1>
              <p className="mt-3 text-sm text-muted">
                {[post.author || 'KrushiSetu', postDate(post.publishDate, t.locale), text.readMinutes(post.readMinutes)].join(' · ')}
              </p>
              {post.cover && <img src={post.cover} alt="" className="mt-6 aspect-video w-full rounded-[28px] object-cover" />}
              {post.excerpt && <p className="mt-6 text-lg leading-relaxed text-foreground">{post.excerpt}</p>}
              <Markdown
                text={post.body}
                className="mt-6 space-y-4 text-[17px] leading-relaxed break-words text-foreground/90"
                headingClass="pt-2 text-xl font-bold text-foreground"
                linkClass="font-medium text-primary underline"
              />
            </article>
            {post.related.length > 0 && (
              <section aria-labelledby="related" className="mt-12 border-t border-card-line pt-8">
                <h2 id="related" className="mb-5 text-xl font-semibold text-foreground">
                  {text.related}
                </h2>
                <ul className="grid gap-5 sm:grid-cols-2">
                  {post.related.map((other) => (
                    <li key={other.id}>
                      <PostCard t={t} post={other} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  )
}

export default ArticlePage
