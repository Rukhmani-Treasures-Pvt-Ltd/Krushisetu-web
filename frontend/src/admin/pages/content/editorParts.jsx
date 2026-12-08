import { useRef, useState } from 'react'
import { Bold, Heading2, ImagePlus, Italic, Link2, List } from 'lucide-react'
import { compressImage } from '../../../lib/images.js'
import { toast } from '../../lib/toast.js'
import { Button } from '../../ui/basics.jsx'
import { Textarea } from '../../ui/Form.jsx'
import { Tabs } from '../../ui/Tabs.jsx'

const tools = [
  ['Bold', Bold],
  ['Italic', Italic],
  ['Heading', Heading2],
  ['Bullet list', List],
  ['Link', Link2],
]

// Renders the small markdown subset the editor writes: ## headings, **bold**, *italic*, - lists, [links](url).
function inline(text, key) {
  const parts = []
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g
  let last = 0
  let m
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    const t = m[0]
    if (t.startsWith('**')) parts.push(<strong key={`${key}-${m.index}`}>{t.slice(2, -2)}</strong>)
    else if (t.startsWith('*')) parts.push(<em key={`${key}-${m.index}`}>{t.slice(1, -1)}</em>)
    else {
      const [, label, href] = t.match(/\[([^\]]+)\]\(([^)]+)\)/)
      parts.push(
        <a key={`${key}-${m.index}`} href={/^(https?:)?\//.test(href) ? href : '#'} className="text-green-700 underline">
          {label}
        </a>,
      )
    }
    last = m.index + t.length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

function Markdown({ text }) {
  const blocks = String(text ?? '').split(/\n{2,}/)
  return (
    <div className="space-y-3 text-sm leading-relaxed text-gray-700">
      {blocks.map((block, i) => {
        const lines = block.split('\n')
        if (lines.every((l) => /^[-*] /.test(l)))
          return (
            <ul key={i} className="list-disc space-y-1 pl-5">
              {lines.map((l, j) => (
                <li key={j}>{inline(l.slice(2), `${i}-${j}`)}</li>
              ))}
            </ul>
          )
        if (block.startsWith('## '))
          return (
            <h3 key={i} className="text-base font-bold text-gray-900">
              {inline(block.slice(3), i)}
            </h3>
          )
        return <p key={i}>{lines.map((l, j) => [j > 0 && <br key={`b${j}`} />, ...inline(l, `${i}-${j}`)])}</p>
      })}
    </div>
  )
}

export function RichText({ id, value, onChange, invalid }) {
  const ref = useRef(null)
  const [mode, setMode] = useState('write')
  const wrap = (before, after = before, placeholder = 'text') => {
    const el = ref.current
    if (!el) return
    const { selectionStart: s, selectionEnd: e } = el
    const picked = value.slice(s, e) || placeholder
    onChange(value.slice(0, s) + before + picked + after + value.slice(e))
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(s + before.length, s + before.length + picked.length)
    })
  }
  const linePrefix = (prefix) => {
    const el = ref.current
    const start = value.lastIndexOf('\n', el.selectionStart - 1) + 1
    onChange(value.slice(0, start) + prefix + value.slice(start))
    requestAnimationFrame(() => el.focus())
  }
  const apply = (label) => {
    if (label === 'Bold') wrap('**')
    else if (label === 'Italic') wrap('*')
    else if (label === 'Heading') linePrefix('## ')
    else if (label === 'Bullet list') linePrefix('- ')
    else wrap('[', '](https://)', 'link text')
  }
  return (
    <div className={`overflow-hidden rounded-lg border ${invalid ? 'border-red-500' : 'border-gray-300'}`}>
      <div className="flex items-center justify-between gap-2 border-b border-gray-200 bg-gray-50 px-2 py-1">
        <div className="flex gap-0.5" role="toolbar" aria-label="Formatting">
          {tools.map(([label, Icon]) => (
            <button key={label} type="button" title={label} aria-label={label} disabled={mode === 'preview'} onClick={() => apply(label)} className="grid size-8 place-items-center rounded-md text-gray-600 hover:bg-white hover:text-gray-900 disabled:opacity-40">
              <Icon className="size-4" aria-hidden="true" />
            </button>
          ))}
        </div>
        <Tabs variant="pill" label="Editor mode" value={mode} onChange={setMode} tabs={[{ id: 'write', label: 'Write' }, { id: 'preview', label: 'Preview' }]} />
      </div>
      {mode === 'write' ? (
        <Textarea id={id} ref={ref} rows={14} value={value} onChange={(e) => onChange(e.target.value)} className="rounded-none border-0 font-mono text-[13px] focus:ring-0" />
      ) : (
        <div className="min-h-[22rem] p-4">
          <Markdown text={value} />
        </div>
      )}
    </div>
  )
}

// Pick a cover image from the device; it is resized and stored with the post.
export function ImageField({ id, value, onChange, invalid }) {
  const input = useRef(null)
  const choose = () => input.current?.click()
  async function upload(e) {
    const [file] = e.target.files
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) return toast(`${file.name}: please choose an image`, 'error')
    onChange(await compressImage(file, 1600, 0.8))
  }
  return (
    <div>
      <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={upload} />
      {value ? (
        <div className="relative overflow-hidden rounded-lg border border-gray-200">
          <img src={value} alt="Selected" className="aspect-[3/1] w-full object-cover" />
          <div className="absolute right-2 bottom-2 flex gap-2">
            <Button size="sm" variant="secondary" onClick={choose}>
              Change
            </Button>
            <Button size="sm" variant="secondary" onClick={() => onChange('')}>
              Remove
            </Button>
          </div>
        </div>
      ) : (
        <button
          id={id}
          type="button"
          onClick={choose}
          className={`flex w-full flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed px-4 py-8 text-sm text-gray-600 hover:border-green-600 hover:text-green-700 ${invalid ? 'border-red-400' : 'border-gray-300'}`}
        >
          <ImagePlus className="size-6" aria-hidden="true" />
          Upload Image
        </button>
      )}
    </div>
  )
}
