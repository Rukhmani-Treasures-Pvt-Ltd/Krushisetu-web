import { useState } from 'react'
import { ChevronDown, ExternalLink, Save, Trash2 } from 'lucide-react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { Markdown } from '../../../components/Markdown.jsx'
import { blankRecord, contentTypes, deleteContent, labelFor, optionsFor, saveContent, slugify } from '../../lib/content.js'
import { date, fmt } from '../../lib/format.js'
import { problem, useServer } from '../../lib/server.js'
import { toast } from '../../lib/toast.js'
import { Button, Card, LinkButton, PageHeader } from '../../ui/basics.jsx'
import { Pill } from '../../ui/Badge.jsx'
import { Field, Input, Select, Textarea } from '../../ui/Form.jsx'
import { LoadError, Loading } from '../../ui/Live.jsx'
import { ImageField, RichText } from './editorParts.jsx'

// Add or edit a blog post or an FAQ.
export default function ContentEditor({ type }) {
  const { id } = useParams()
  const def = contentTypes[type]
  const valid = !id || /^\d+$/.test(id)
  const { data, status, error, reload } = useServer(id && valid ? `${def.path}${id}/` : null)
  if (!valid) return <Navigate to={`/admin/content/${type}`} replace />
  if (id && !data) {
    return (
      <div>
        <PageHeader title={`Edit ${def.one}`} crumbs={[['Dashboard', '/admin'], ['Content', '/admin/content'], [def.label, `/admin/content/${type}`], ['Edit']]} />
        <Card>{status === 'error' ? <LoadError error={error} onRetry={reload} /> : <Loading />}</Card>
      </div>
    )
  }
  return <Editor key={id ?? 'new'} type={type} existing={id ? data : null} />
}

function Editor({ type, existing }) {
  const navigate = useNavigate()
  const def = contentTypes[type]
  const [form, setForm] = useState(() => (existing ? { ...blankRecord(type), ...existing, publishedAt: existing.publishedAt ?? '' } : blankRecord(type)))
  const [slugTouched, setSlugTouched] = useState(Boolean(existing?.slug))
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const set = (key, value) => {
    const next = { ...form, [key]: value }
    for (const f of def.fields) if (f.type === 'slug' && f.from === key && !slugTouched) next[f.key] = slugify(value)
    setForm(next)
  }

  async function submit(e) {
    e.preventDefault()
    const next = {}
    for (const f of def.fields) {
      const v = form[f.key]
      if (f.required && (v === '' || v == null)) next[f.key] = `${f.label} is required`
      else if (f.max && String(v ?? '').length > f.max) next[f.key] = `Keep it under ${f.max} characters`
    }
    setErrors(next)
    if (Object.keys(next).length) return
    setSaving(true)
    try {
      await saveContent(type, form, existing?.id)
      navigate(`/admin/content/${type}`)
    } catch (error) {
      setSaving(false)
      const fields = error.code === 'invalid' ? Object.fromEntries(Object.entries(error.body ?? {}).map(([k, v]) => [k, [v].flat()[0]])) : {}
      setErrors(fields)
      toast(problem(error), 'error')
    }
  }

  const input = (f) => (
    <Field key={f.key} label={f.label} required={f.required} error={errors[f.key]} hint={f.max ? `${String(form[f.key] ?? '').length}/${f.max}${f.hint ? ` · ${f.hint}` : ''}` : f.hint}>
      {({ id: fid, invalid }) => {
        const value = form[f.key] ?? ''
        if (f.type === 'richtext') return <RichText id={fid} invalid={invalid} value={value} onChange={(v) => set(f.key, v)} />
        if (f.type === 'textarea') return <Textarea id={fid} invalid={invalid} rows={f.side ? 3 : 4} value={value} onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder} />
        if (f.type === 'select') return <Select id={fid} invalid={invalid} options={optionsFor(type, f)} value={value} onChange={(e) => set(f.key, e.target.value)} />
        if (f.type === 'date') return <Input id={fid} invalid={invalid} type="date" value={String(value).slice(0, 10)} onChange={(e) => set(f.key, e.target.value)} />
        if (f.type === 'number') return <Input id={fid} invalid={invalid} type="number" min={0} max={9999} value={value} onChange={(e) => set(f.key, Math.max(0, Number(e.target.value) || 0))} />
        if (f.type === 'image') return <ImageField id={fid} invalid={invalid} value={value} onChange={(v) => set(f.key, v)} />
        if (f.type === 'slug')
          return (
            <div className={`flex items-center overflow-hidden rounded-lg border ${invalid ? 'border-red-500' : 'border-gray-300'} focus-within:ring-2 focus-within:ring-green-600`}>
              <span className="shrink-0 border-r border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-500">{f.prefix}</span>
              <input
                id={fid}
                className="min-w-0 flex-1 px-3 py-2 text-sm outline-none"
                value={value}
                onChange={(e) => {
                  setSlugTouched(true)
                  set(f.key, slugify(e.target.value))
                }}
              />
            </div>
          )
        return <Input id={fid} invalid={invalid} value={value} onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder} />
      }}
    </Field>
  )

  const main = def.fields.filter((f) => !f.side)
  const side = def.fields.filter((f) => f.side)
  const live = existing && existing.status === def.live

  return (
    <form onSubmit={submit} noValidate>
      <PageHeader
        title={existing ? `Edit ${def.one}` : `Add ${def.one}`}
        crumbs={[['Dashboard', '/admin'], ['Content', '/admin/content'], [def.label, `/admin/content/${type}`], [existing ? 'Edit' : 'Add']]}
        actions={
          <>
            {existing && (
              <Button variant="danger-outline" icon={Trash2} onClick={() => deleteContent(type, [existing], () => navigate(`/admin/content/${type}`))}>
                Delete
              </Button>
            )}
            {live && (
              <LinkButton variant="outline" icon={ExternalLink} to={def.publicPath(existing)}>
                View on Website
              </LinkButton>
            )}
            <LinkButton variant="secondary" to={`/admin/content/${type}`}>
              Cancel
            </LinkButton>
            <Button type="submit" icon={Save} disabled={saving}>
              {saving ? 'Saving…' : existing ? 'Save Changes' : `Create ${def.one}`}
            </Button>
          </>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <Card title={`${def.one} Details`}>
            <div className="space-y-4">{main.map(input)}</div>
          </Card>
          <Card title="Preview" subtitle="How it will look to users">
            <Preview type={type} item={form} />
          </Card>
        </div>
        <Card title="Settings" className="self-start">
          <div className="space-y-4">{side.map(input)}</div>
          {existing && (
            <div className="mt-4 space-y-1 text-xs text-gray-500">
              <p>
                Last updated {date(existing.updatedAt)}
                {existing.updatedBy ? ` by ${existing.updatedBy}` : ''}
              </p>
              {type === 'blogs' && <p>{fmt(existing.views)} views</p>}
              {type === 'faqs' && <p>Helpful: {fmt(existing.helpfulYes)} yes · {fmt(existing.helpfulNo)} no</p>}
            </div>
          )}
        </Card>
      </div>
    </form>
  )
}

function Preview({ type, item }) {
  if (type === 'blogs') {
    const cover = typeof item.image === 'string' ? item.image : item.image?.url
    return (
      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <article className="self-start overflow-hidden rounded-xl border border-gray-200">
          {cover ? <img src={cover} alt="" className="aspect-video w-full object-cover" /> : <div className="aspect-video bg-gray-100" />}
          <div className="p-4">
            <Pill tone="green">{labelFor(type, item.category)}</Pill>
            <p className="mt-2 font-bold text-gray-900">{item.title || 'Blog title'}</p>
            <p className="mt-1 line-clamp-3 text-sm text-gray-600">{item.excerpt || String(item.content ?? '').replace(/[#*[\]()]/g, '').slice(0, 140)}</p>
            <p className="mt-2 text-xs text-gray-500">
              {item.author || 'KrushiSetu Team'} · {item.publishedAt ? date(item.publishedAt) : 'Not published'}
            </p>
          </div>
        </article>
        <div className="min-w-0 rounded-xl border border-gray-200 p-4">
          <p className="mb-3 text-lg font-bold text-gray-900">{item.title || 'Blog title'}</p>
          <Markdown text={item.content || 'The article text appears here.'} />
        </div>
      </div>
    )
  }
  return (
    <div className="space-y-3">
      {[['English', item.question, item.answer], ['Hindi', item.questionHi, item.answerHi], ['Marathi', item.questionMr, item.answerMr]]
        .filter(([, q], i) => i === 0 || q)
        .map(([lang, q, a]) => (
          <details key={lang} open className="max-w-xl rounded-xl border border-gray-200 p-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold text-gray-900">
              <span>
                <span className="mr-2 text-xs font-medium text-gray-500">{lang}</span>
                {q || 'Question'}
              </span>
              <ChevronDown className="size-4 shrink-0 text-gray-500" aria-hidden="true" />
            </summary>
            <p className="mt-2 text-sm whitespace-pre-line text-gray-600">{a || 'Answer'}</p>
          </details>
        ))}
    </div>
  )
}
