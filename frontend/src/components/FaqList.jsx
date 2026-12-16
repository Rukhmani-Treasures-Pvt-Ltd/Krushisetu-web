import { useState } from 'react'
import { ChevronDown, ThumbsDown, ThumbsUp } from 'lucide-react'
import { faqText, votedOn, voteFaq } from '../lib/content.js'
import { useLanguage } from '../lib/language.js'

// FAQs as an accordion: one open at a time. Each open answer asks "Was this helpful?" once.
export function FaqList({ t, items, compact = false, openFirst = false }) {
  const language = useLanguage()
  const [open, setOpen] = useState(openFirst && items[0] ? items[0].id : null)
  return (
    <ul className={`divide-y divide-card-line overflow-hidden ${compact ? 'rounded-2xl bg-white ring-1 ring-card-line' : 'rounded-[28px] bg-white shadow-sm ring-1 ring-card-line'}`}>
      {items.map((faq) => {
        const { question, answer } = faqText(faq, language)
        const shown = open === faq.id
        return (
          <li key={faq.id}>
            <h3>
              <button
                type="button"
                aria-expanded={shown}
                aria-controls={`faq-${faq.id}`}
                onClick={() => setOpen(shown ? null : faq.id)}
                className={`flex w-full items-center justify-between gap-3 text-left font-medium text-foreground transition hover:bg-primary-soft/30 ${compact ? 'px-4 py-3 text-sm' : 'px-5 py-4'}`}
              >
                <span className="min-w-0 break-words">{question}</span>
                <ChevronDown className={`size-4 shrink-0 text-muted transition ${shown ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
            </h3>
            {shown && (
              <div id={`faq-${faq.id}`} className={compact ? 'px-4 pb-4' : 'px-5 pb-5'}>
                <p className={`leading-relaxed break-words whitespace-pre-line text-muted ${compact ? 'text-sm' : ''}`}>{answer}</p>
                <Helpful t={t} id={faq.id} />
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function Helpful({ t, id }) {
  const [voted, setVoted] = useState(() => votedOn(id))
  const text = t.content.faq
  if (voted) return <p className="mt-3 text-xs text-primary">{text.thanks}</p>
  const vote = (helpful) => {
    setVoted(helpful ? 'yes' : 'no')
    voteFaq(id, helpful)
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
      <span>{text.helpful}</span>
      <button type="button" onClick={() => vote(true)} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 ring-1 ring-card-line transition hover:bg-primary-soft hover:text-primary">
        <ThumbsUp className="size-3.5" aria-hidden="true" />
        {text.yes}
      </button>
      <button type="button" onClick={() => vote(false)} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 ring-1 ring-card-line transition hover:bg-red-50 hover:text-red-600">
        <ThumbsDown className="size-3.5" aria-hidden="true" />
        {text.no}
      </button>
    </div>
  )
}
