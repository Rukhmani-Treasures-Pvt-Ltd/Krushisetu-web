// Content types managed under Content Management (blogs and FAQs): their fields and filters.
// The list page and the editor page are both driven by these definitions.
import { confirmAction } from './confirm.js'
import { getDb, insertRecord, nextId, removeRecord, updateRecord } from './db.js'
import { toast } from './toast.js'

export const slugify = (text) => text.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

const statusOptions = {
  blog: [['published', 'Published'], ['draft', 'Draft'], ['scheduled', 'Scheduled']],
  active: [['active', 'Active'], ['inactive', 'Inactive']],
}

// field: { key, label, type: text|textarea|richtext|select|date|image|slug, options, required, side, hint, placeholder }
export const contentTypes = {
  blogs: {
    label: 'Blogs', one: 'Blog Post', prefix: 'BL', titleKey: 'title', statuses: statusOptions.blog,
    description: 'Articles with farming tips, market insights and scheme updates.',
    categories: ['Crop Guide', 'Market Insights', 'Farming Tips', 'Government', 'Platform'],
    fields: [
      { key: 'title', label: 'Title', type: 'text', required: true },
      { key: 'slug', label: 'URL Slug', type: 'slug', from: 'title', prefix: 'krushisetu.in/blog/' },
      { key: 'excerpt', label: 'Short Summary', type: 'textarea', max: 200, placeholder: 'Shown on the blog list' },
      { key: 'content', label: 'Content', type: 'richtext', required: true },
      { key: 'status', label: 'Status', type: 'select', options: statusOptions.blog, side: true },
      { key: 'publishedAt', label: 'Publish Date', type: 'date', side: true, hint: 'Future date for scheduled posts' },
      { key: 'category', label: 'Category', type: 'select', options: 'categories', side: true, required: true },
      { key: 'author', label: 'Author', type: 'text', side: true },
      { key: 'image', label: 'Cover Image', type: 'image', side: true },
    ],
  },
  faqs: {
    label: 'FAQs', one: 'FAQ', prefix: 'FQ', titleKey: 'question', statuses: statusOptions.active,
    description: 'Questions and answers on the help page.',
    categories: ['General', 'Farmers', 'Buyers', 'Payments', 'Account'],
    fields: [
      { key: 'question', label: 'Question', type: 'text', required: true },
      { key: 'answer', label: 'Answer', type: 'textarea', required: true },
      { key: 'status', label: 'Status', type: 'select', options: statusOptions.active, side: true },
      { key: 'category', label: 'Category', type: 'select', options: 'categories', side: true },
    ],
  },
}

export function optionsFor(type, field) {
  return typeof field.options === 'string' ? contentTypes[type][field.options] : field.options
}

export function blankRecord(type) {
  const def = contentTypes[type]
  const record = {}
  for (const f of def.fields) record[f.key] = f.type === 'select' ? (optionsFor(type, f)[0]?.[0] ?? optionsFor(type, f)[0]) : ''
  record.status = type === 'blogs' ? 'draft' : 'active'
  return record
}

export function saveContent(type, fields, id) {
  const def = contentTypes[type]
  const stamp = { updatedAt: new Date().toISOString() }
  if (type === 'blogs' && fields.status === 'published' && !fields.publishedAt) stamp.publishedAt = new Date().toISOString().slice(0, 10)
  if (id) {
    updateRecord(type, id, { ...fields, ...stamp })
    toast(`${def.one} saved`)
    return id
  }
  const record = insertRecord(type, { id: nextId(type, def.prefix, 3), ...fields, ...stamp })
  toast(`${def.one} created`)
  return record.id
}

export function setContentStatus(type, ids, status) {
  for (const id of ids) updateRecord(type, id, { status, updatedAt: new Date().toISOString() })
  const def = contentTypes[type]
  toast(ids.length === 1 ? `${def.one} ${status === 'published' || status === 'active' ? 'is live' : `set to ${status}`}` : `${ids.length} ${def.label.toLowerCase()} updated`)
}

export async function deleteContent(type, ids, after) {
  const def = contentTypes[type]
  const items = getDb()[type].filter((x) => ids.includes(x.id))
  const ok = await confirmAction({
    title: items.length === 1 ? `Delete “${items[0][def.titleKey]}”?` : `Delete ${items.length} ${def.label.toLowerCase()}?`,
    text: 'This cannot be undone.',
    danger: true,
    confirmLabel: 'Delete',
  })
  if (ok === false) return
  for (const id of ids) removeRecord(type, id)
  toast(items.length === 1 ? `${def.one} deleted` : `${items.length} ${def.label.toLowerCase()} deleted`)
  after?.()
}
