import { ArrowLeft, FileText, ShieldCheck } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { useT } from '../lib/i18n.js'

const SUPPORT_EMAIL = 'support@krushisetu.com'
const icons = { privacy: ShieldCheck, terms: FileText }

// The text (in t.policy) is a plain-language draft that describes what the app does today.
// It must be reviewed (ideally by a lawyer) before launch.
function PolicyPage({ kind }) {
  const t = useT()
  const navigate = useNavigate()
  const { title, sections } = t.policy[kind]
  const Icon = icons[kind]
  const other = kind === 'privacy' ? 'terms' : 'privacy'

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8faf8]">
      <div className="mx-auto max-w-3xl px-4 py-8 md:py-12">
        <button type="button" onClick={() => navigate(-1)} className="group inline-flex items-center gap-2 text-sm text-muted transition hover:text-foreground">
          <ArrowLeft className="size-4 transition group-hover:-translate-x-1" aria-hidden="true" />
          {t.common.back}
        </button>

        <div className="mt-6 flex items-center gap-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
            <Icon className="size-7" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">{title}</h1>
            <p className="mt-1 text-sm text-muted">{t.brand}</p>
          </div>
        </div>

        <p className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{t.policy.draft}</p>

        <div className="stagger mt-6 space-y-4">
          {sections.map(({ heading, body }) => (
            <section key={heading} className="rounded-[28px] bg-white p-6 shadow-sm ring-1 ring-card-line">
              <h2 className="text-lg font-semibold text-foreground">{heading}</h2>
              <ul className="mt-3 space-y-2 text-muted">
                {body.map((line) => (
                  <li key={line} className="flex gap-2.5">
                    <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                    {line}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <p className="mt-8 text-center text-sm text-muted">
          {t.policy.questions}{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-primary hover:underline">
            {SUPPORT_EMAIL}
          </a>
          {' · '}
          <Link to={`/${other}`} className="font-medium text-primary hover:underline">
            {t.policy[other].title}
          </Link>
        </p>
      </div>
    </main>
  )
}

export default PolicyPage
