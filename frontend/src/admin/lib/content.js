// Content Management (blog posts and FAQs): their fields, and saving them to the server
// (/api/admin/content/articles/ and /api/admin/content/faqs/). The list page and the editor
// page are both driven by these definitions.
import { uploadName } from '../../lib/images.js'
import { confirmAction } from './confirm.js'
import { problem, refresh, send } from './server.js'
import { toast } from './toast.js'

export const slugify = (text) => text.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

const statusOptions = {
  blog: [['published', 'Published'], ['draft', 'Draft'], ['scheduled', 'Scheduled']],
  active: [['active', 'Active'], ['inactive', 'Inactive']],
}
export const languageOptions = [['en', 'English'], ['hi', 'Hindi'], ['mr', 'Marathi']]
const translation = 'Optional. Readers in this language see the English text when it is empty.'

// field: { key, label, type: text|textarea|richtext|select|date|image|slug|number, options, required, side, hint, placeholder }
export const contentTypes = {
  blogs: {
    label: 'Blogs', one: 'Blog Post', path: '/admin/content/articles/', titleKey: 'title', statuses: statusOptions.blog,
    live: 'published', off: 'draft', publicPath: (x) => `/blog/${x.slug}`,
    description: 'Articles with farming tips, market insights and scheme updates, shown at /blog.',
    categories: [['crop_guide', 'Crop Guide'], ['market', 'Market Insights'], ['tips', 'Farming Tips'], ['government', 'Government Schemes'], ['platform', 'KrushiSetu Updates']],
    fields: [
      { key: 'title', label: 'Title', type: 'text', required: true, max: 150 },
      { key: 'slug', label: 'URL Slug', type: 'slug', from: 'title', prefix: '/blog/', hint: 'Made from the title if left empty' },
      { key: 'excerpt', label: 'Short Summary', type: 'textarea', max: 200, placeholder: 'Shown on the blog list' },
      { key: 'content', label: 'Content', type: 'richtext', required: true },
      { key: 'status', label: 'Status', type: 'select', options: statusOptions.blog, side: true },
      { key: 'publishedAt', label: 'Publish Date', type: 'date', side: true, hint: 'A future date for scheduled posts. Empty = today when published' },
      { key: 'category', label: 'Category', type: 'select', options: 'categories', side: true, required: true },
      { key: 'language', label: 'Language', type: 'select', options: languageOptions, side: true },
      { key: 'author', label: 'Author', type: 'text', side: true, max: 80, placeholder: 'KrushiSetu Team' },
      { key: 'image', label: 'Cover Image', type: 'image', side: true },
    ],
  },
  faqs: {
    label: 'FAQs', one: 'FAQ', path: '/admin/content/faqs/', titleKey: 'question', statuses: statusOptions.active,
    live: 'active', off: 'inactive', publicPath: () => '/faq',
    description: 'Questions and answers on /faq and the help pages. Users are offered matching answers before they ask support.',
    categories: [['general', 'General'], ['farmers', 'For Farmers'], ['buyers', 'For Buyers'], ['payments', 'Payments & Credits'], ['account', 'Account & Sign-in']],
    fields: [
      { key: 'question', label: 'Question', type: 'text', required: true, max: 200 },
      { key: 'answer', label: 'Answer', type: 'textarea', required: true, max: 3000 },
      { key: 'questionHi', label: 'Question in Hindi', type: 'text', max: 200, hint: translation },
      { key: 'answerHi', label: 'Answer in Hindi', type: 'textarea', max: 3000 },
      { key: 'questionMr', label: 'Question in Marathi', type: 'text', max: 200, hint: translation },
      { key: 'answerMr', label: 'Answer in Marathi', type: 'textarea', max: 3000 },
      { key: 'status', label: 'Status', type: 'select', options: statusOptions.active, side: true },
      { key: 'category', label: 'Category', type: 'select', options: 'categories', side: true },
      { key: 'position', label: 'Order', type: 'number', side: true, hint: 'Lower numbers come first in their category' },
    ],
  },
}

export function optionsFor(type, field) {
  return typeof field.options === 'string' ? contentTypes[type][field.options] : field.options
}

export const labelFor = (type, value) => Object.fromEntries(contentTypes[type].categories)[value] ?? value

export function blankRecord(type) {
  const record = {}
  for (const f of contentTypes[type].fields) record[f.key] = f.type === 'select' ? optionsFor(type, f)[0][0] : f.type === 'number' ? 0 : ''
  record.status = type === 'blogs' ? 'draft' : 'active'
  return record
}

// Saves the form; returns the saved record. Throws ApiError (field errors in error.body).
// A newly picked cover is uploaded after the post itself is saved.
export async function saveContent(type, form, id) {
  const def = contentTypes[type]
  const body = Object.fromEntries(def.fields.filter((f) => f.type !== 'image').map((f) => [f.key, form[f.key] === '' && f.type === 'date' ? null : form[f.key]]))
  let record = await send(id ? `${def.path}${id}/` : def.path, body, id ? 'PATCH' : 'POST')
  if (type === 'blogs') {
    try {
      if (form.image && typeof form.image === 'object') {
        const upload = new FormData()
        upload.append('image', form.image.blob, uploadName(form.image.blob, 'cover'))
        record = await send(`${def.path}${record.id}/cover/`, upload)
      } else if (!form.image && record.image) {
        record = await send(`${def.path}${record.id}/cover/`, undefined, 'DELETE')
      }
    } catch (error) {
      toast(`Saved, but the cover image was not: ${problem(error)}`, 'error')
    }
  }
  refresh('/admin/content/')
  toast(id ? `${def.one} saved` : `${def.one} created`)
  return record
}

export async function setContentStatus(type, ids, status) {
  const def = contentTypes[type]
  const results = await Promise.allSettled(ids.map((id) => send(`${def.path}${id}/`, { status }, 'PATCH')))
  refresh('/admin/content/')
  const failed = results.filter((r) => r.status === 'rejected')
  if (failed.length) return toast(problem(failed[0].reason), 'error')
  toast(ids.length === 1 ? `${def.one} ${status === def.live ? 'is live' : `set to ${status}`}` : `${ids.length} ${def.label.toLowerCase()} updated`)
}

// items: the records to delete (for the question's wording).
export async function deleteContent(type, items, after) {
  const def = contentTypes[type]
  const ok = await confirmAction({
    title: items.length === 1 ? `Delete “${items[0][def.titleKey]}”?` : `Delete ${items.length} ${def.label.toLowerCase()}?`,
    text: 'This cannot be undone.',
    danger: true,
    confirmLabel: 'Delete',
  })
  if (ok === false) return
  const results = await Promise.allSettled(items.map((x) => send(`${def.path}${x.id}/`, undefined, 'DELETE')))
  refresh('/admin/content/')
  const failed = results.filter((r) => r.status === 'rejected')
  if (failed.length) return toast(problem(failed[0].reason), 'error')
  toast(items.length === 1 ? `${def.one} deleted` : `${items.length} ${def.label.toLowerCase()} deleted`)
  after?.()
}
