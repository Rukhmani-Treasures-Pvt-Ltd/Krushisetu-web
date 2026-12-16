// Shows the small markdown subset the admin editor writes: ## headings, **bold**, *italic*, - lists,
// [links](url). Used by the blog page and by the editor's preview, so staff see what readers see.
// No HTML is ever inserted: every piece is a React element, and only web or site links are kept.

const safeHref = (href) => (/^https?:\/\//.test(href) || /^\/(?!\/)/.test(href) ? href : null)

function inline(text, key, linkClass) {
  const parts = []
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\((?:[^()\s]|\([^()\s]*\))+\))/g
  let last = 0
  let m
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    const t = m[0]
    const k = `${key}-${m.index}`
    if (t.startsWith('**')) parts.push(<strong key={k}>{t.slice(2, -2)}</strong>)
    else if (t.startsWith('*')) parts.push(<em key={k}>{t.slice(1, -1)}</em>)
    else {
      const [, label, href] = t.match(/\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/)
      const to = safeHref(href)
      const external = to?.startsWith('http')
      parts.push(
        to ? (
          <a key={k} href={to} className={linkClass} {...(external && { target: '_blank', rel: 'noopener noreferrer' })}>
            {label}
          </a>
        ) : (
          label
        ),
      )
    }
    last = m.index + t.length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

export function Markdown({ text, className = 'space-y-3 text-sm leading-relaxed text-gray-700', headingClass = 'text-base font-bold text-gray-900', linkClass = 'text-green-700 underline' }) {
  const blocks = String(text ?? '').replace(/\r\n/g, '\n').split(/\n{2,}/).filter((b) => b.trim())
  return (
    <div className={className}>
      {blocks.map((block, i) => {
        const lines = block.split('\n')
        if (lines.every((l) => /^[-*] /.test(l)))
          return (
            <ul key={i} className="list-disc space-y-1 pl-5">
              {lines.map((l, j) => (
                <li key={j}>{inline(l.slice(2), `${i}-${j}`, linkClass)}</li>
              ))}
            </ul>
          )
        if (block.startsWith('## '))
          return (
            <h2 key={i} className={headingClass}>
              {inline(block.slice(3), i, linkClass)}
            </h2>
          )
        return <p key={i}>{lines.map((l, j) => [j > 0 && <br key={`b${j}`} />, ...inline(l, `${i}-${j}`, linkClass)])}</p>
      })}
    </div>
  )
}
