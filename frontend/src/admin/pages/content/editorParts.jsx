import { useRef, useState } from 'react'
import { Bold, Heading2, ImagePlus, Italic, Link2, List } from 'lucide-react'
import { Markdown } from '../../../components/Markdown.jsx'
import { compressPhoto } from '../../../lib/images.js'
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

// The cover image. `value` is the saved image's URL, a newly picked photo { blob, url } (uploaded
// when the post is saved), or '' for none. The photo is shrunk here; the server checks and resizes it again.
export function ImageField({ id, value, onChange, invalid }) {
  const input = useRef(null)
  const choose = () => input.current?.click()
  const preview = typeof value === 'string' ? value : value?.url
  async function upload(e) {
    const [file] = e.target.files
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) return toast(`${file.name}: please choose an image`, 'error')
    try {
      onChange(await compressPhoto(file, 1600, 0.85))
    } catch {
      toast(`${file.name}: this image could not be read`, 'error')
    }
  }
  return (
    <div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={upload} />
      {preview ? (
        <div className="relative overflow-hidden rounded-lg border border-gray-200">
          <img src={preview} alt="Selected cover" className="aspect-[3/1] w-full object-cover" />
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
