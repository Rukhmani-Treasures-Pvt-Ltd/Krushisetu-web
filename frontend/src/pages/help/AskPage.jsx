import { useState } from 'react'
import { Send } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router'
import { FaqList } from '../../components/FaqList.jsx'
import { SendButton } from '../../components/HelpParts.jsx'
import { BackLink } from '../../components/RequirementParts.jsx'
import { useFaqs } from '../../lib/content.js'
import { useT } from '../../lib/i18n.js'
import { panel } from '../../lib/requirements.js'
import { helpInput, helpLabel, openTicket, sendError, topics } from '../../lib/support.js'

// /help/new: ask KrushiSetu a question. ?topic=boost picks the topic (links from other pages).
function AskPage() {
  const t = useT()
  const text = t.support
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [draft, setDraft] = useState(() => ({ topic: topics.includes(params.get('topic')) ? params.get('topic') : '', subject: '', message: '' }))
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const set = (field) => (event) => {
    setDraft((d) => ({ ...d, [field]: event.target.value }))
    setFailed('')
  }
  const ready = draft.topic && draft.subject.trim().length >= 5 && draft.message.trim().length >= 10

  async function submit(event) {
    event.preventDefault()
    if (!ready) return setFailed('short')
    setBusy(true)
    setFailed('')
    try {
      const ticket = await openTicket({ topic: draft.topic, subject: draft.subject.trim(), message: draft.message.trim() })
      navigate(`/help/${ticket.id}`, { replace: true })
    } catch (error) {
      setFailed(sendError(error))
      setBusy(false)
    }
  }

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8faf8]">
      <form onSubmit={submit} noValidate className="mx-auto max-w-xl animate-fade-up px-4 py-8 md:py-10">
        <BackLink to="/help" label={text.back} />
        <h1 className="mt-4 mb-1 text-3xl font-bold tracking-tight text-foreground">{text.form.title}</h1>
        <p className="mb-6 text-muted">{text.intro}</p>

        <div className={`space-y-5 ${panel}`}>
          <div>
            <label htmlFor="help-topic" className={helpLabel}>
              {text.form.topic}
            </label>
            <select id="help-topic" value={draft.topic} onChange={set('topic')} required className={`h-12 ${helpInput}`}>
              <option value="" disabled>
                {text.form.pickTopic}
              </option>
              {topics.map((id) => (
                <option key={id} value={id}>
                  {text.topics[id]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="help-subject" className={helpLabel}>
              {text.form.subject}
            </label>
            <input id="help-subject" value={draft.subject} onChange={set('subject')} maxLength={120} placeholder={text.form.subjectPlaceholder} required className={`h-12 ${helpInput}`} />
          </div>
          <div>
            <label htmlFor="help-message" className={helpLabel}>
              {text.form.message}
            </label>
            <textarea
              id="help-message"
              value={draft.message}
              onChange={set('message')}
              maxLength={2000}
              rows={6}
              placeholder={text.form.messagePlaceholder}
              required
              className={`py-3 ${helpInput}`}
            />
          </div>
        </div>

        <Suggestions t={t} subject={draft.subject} message={draft.message} />

        {failed && (
          <p role="alert" className="mt-4 text-center text-sm text-red-600">
            {failed === 'short' ? text.form.tooShort : text.errors[failed]}
          </p>
        )}
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={() => navigate('/help')}
            className="flex h-14 flex-1 items-center justify-center rounded-full border-2 border-primary/20 bg-white font-medium text-foreground transition hover:border-primary/50"
          >
            {text.form.cancel}
          </button>
          <SendButton busy={busy} icon={Send} className="shine h-14 flex-[2]">
            {busy ? text.form.sending : text.form.send}
          </SendButton>
        </div>
      </form>
    </main>
  )
}

// Answers that may solve it before the question is sent: FAQs matching the subject and message.
function Suggestions({ t, subject, message }) {
  const question = subject.trim().length >= 4 ? `${subject} ${message.slice(0, 150)}` : ''
  const { items, searching } = useFaqs(question, { searchOnly: true })
  const shown = searching && question ? items.slice(0, 3) : []
  return (
    <div aria-live="polite">
      {shown.length > 0 && (
        <section aria-labelledby="may-help" className="mt-5 rounded-[28px] bg-primary-soft/50 p-4 ring-1 ring-primary/15 sm:p-5">
          <h2 id="may-help" className="font-semibold text-foreground">
            {t.content.faq.mayHelp}
          </h2>
          <p className="mb-3 text-sm text-muted">{t.content.faq.mayHelpText}</p>
          <FaqList key={shown.map((f) => f.id).join()} t={t} items={shown} compact />
        </section>
      )}
    </div>
  )
}

export default AskPage
