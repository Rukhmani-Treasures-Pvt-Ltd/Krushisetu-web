import { useState } from 'react'
import { ChevronDown, Save, Trash2 } from 'lucide-react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { blankRecord, contentTypes, deleteContent, optionsFor, saveContent, slugify } from '../../lib/content.js'
import { useDb } from '../../lib/db.js'
import { date } from '../../lib/format.js'
import { Button, Card, LinkButton, PageHeader } from '../../ui/basics.jsx'
import { Pill } from '../../ui/Badge.jsx'
import { Field, Input, Select, Textarea } from '../../ui/Form.jsx'
import { ImageField, RichText } from './editorParts.jsx'

// Add or edit a blog post or an FAQ.
export default function ContentEditor({ type }) {
  const { id } = useParams()
  return <Editor key={id ?? 'new'} type={type} id={id} />
}

function Editor({ type, id }) {
  const db = useDb()
  const navigate = useNavigate()
  const def = contentTypes[type]
  const existing = id ? db[type].find((x) => x.id === id) : null
  const [form, setForm] = useState(() => (existing ? { ...existing } : blankRecord(type)))
  const [slugTouched, setSlugTouched] = useState(Boolean(existing?.slug))
  const [errors, setErrors] = useState({})
  if (id && !existing) return <Navigate to={`/admin/content/${type}`} replace />

  const set = (key, value) => {
    const next = { ...form, [key]: value }
    for (const f of def.fields) if (f.type === 'slug' && f.from === key && !slugTouched) next[f.key] = slugify(value)
    setForm(next)
  }

  function submit(e) {
    e.preventDefault()
    const next = {}
    for (const f of def.fields) {
      const v = form[f.key]
      if (f.required && (v === '' || v == null)) next[f.key] = `${f.label} is required`
      else if (f.max && String(v ?? '').length > f.max) next[f.key] = `Keep it under ${f.max} characters`
    }
    const slugField = def.fields.find((f) => f.type === 'slug')
    if (slugField && form.slug && db[type].some((x) => x.slug === form.slug && x.id !== id)) next.slug = 'Another item already uses this URL'
    setErrors(next)
    if (Object.keys(next).length) return
    const { id: _id, ...fields } = form
    saveContent(type, fields, id)
    navigate(`/admin/content/${type}`)
  }

  const input = (f) => (
    <Field key={f.key} label={f.label} required={f.required} error={errors[f.key]} hint={f.max ? `${String(form[f.key] ?? '').length}/${f.max}${f.hint ? ` · ${f.hint}` : ''}` : f.hint}>
      {({ id: fid, invalid }) => {
        const value = form[f.key] ?? ''
        if (f.type === 'richtext') return <RichText id={fid} invalid={invalid} value={value} onChange={(v) => set(f.key, v)} />
        if (f.type === 'textarea') return <Textarea id={fid} invalid={invalid} rows={f.side ? 3 : 4} value={value} onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder} />
        if (f.type === 'select') return <Select id={fid} invalid={invalid} options={optionsFor(type, f)} value={value} onChange={(e) => set(f.key, e.target.value)} />
        if (f.type === 'date') return <Input id={fid} invalid={invalid} type="date" value={String(value).slice(0, 10)} onChange={(e) => set(f.key, e.target.value)} />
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

  return (
    <form onSubmit={submit} noValidate>
      <PageHeader
        title={existing ? `Edit ${def.one}` : `Add ${def.one}`}
        crumbs={[['Dashboard', '/admin'], ['Content', '/admin/content'], [def.label, `/admin/content/${type}`], [existing ? 'Edit' : 'Add']]}
        actions={
          <>
            {existing && (
              <Button variant="danger-outline" icon={Trash2} onClick={() => deleteContent(type, [existing.id], () => navigate(`/admin/content/${type}`))}>
                Delete
              </Button>
            )}
            <LinkButton variant="secondary" to={`/admin/content/${type}`}>
              Cancel
            </LinkButton>
            <Button type="submit" icon={Save}>
              {existing ? 'Save Changes' : `Create ${def.one}`}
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
          {existing?.updatedAt && <p className="mt-4 text-xs text-gray-500">Last updated {date(existing.updatedAt)}</p>}
        </Card>
      </div>
    </form>
  )
}

function Preview({ type, item }) {
  if (type === 'blogs')
    return (
      <article className="max-w-sm overflow-hidden rounded-xl border border-gray-200">
        {item.image ? <img src={item.image} alt="" className="aspect-video w-full object-cover" /> : <div className="aspect-video bg-gray-100" />}
        <div className="p-4">
          <Pill tone="green">{item.category}</Pill>
          <p className="mt-2 font-bold text-gray-900">{item.title || 'Blog title'}</p>
          <p className="mt-1 line-clamp-3 text-sm text-gray-600">{item.excerpt || String(item.content ?? '').replace(/[#*[]()]/g, '').slice(0, 140)}</p>
          <p className="mt-2 text-xs text-gray-500">
            {item.author || 'Admin'} · {item.publishedAt ? date(item.publishedAt) : 'Not published'}
          </p>
        </div>
      </article>
    )
  return (
    <details open className="max-w-xl rounded-xl border border-gray-200 p-4">
      <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-gray-900">
        {item.question || 'Question'}
        <ChevronDown className="size-4 text-gray-500" aria-hidden="true" />
      </summary>
      <p className="mt-2 text-sm text-gray-600">{item.answer || 'Answer'}</p>
    </details>
  )
}
