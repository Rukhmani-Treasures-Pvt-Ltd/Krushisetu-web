import { Check, Languages } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router'
import Logo from '../../components/Logo.jsx'
import { useT } from '../../lib/i18n.js'
import { safeNext, setLanguage, siteLanguages, useLanguage } from '../../lib/language.js'
import AuthShell, { glassCard, primaryButton } from './AuthShell.jsx'

// First step of login and sign-up: pick the site language. The choice applies straight away
// (this page switches too) and is kept for every page after, signed in or not.
function LanguagePage() {
  const t = useT()
  const text = t.languagePage
  const language = useLanguage()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))

  // Continuing also counts as choosing, so the account keeps this language on log-in.
  function goOn() {
    setLanguage(language)
    navigate(next)
  }

  return (
    <AuthShell back="/" backLabel={text.home} width="max-w-lg">
      <div lang={language} className="text-center">
        <Logo className="mx-auto h-16 w-[62px] animate-breathe" />
        <h1 className="mt-5 flex items-center justify-center gap-2 text-3xl font-bold tracking-tight text-foreground">
          <Languages className="size-7 text-primary" aria-hidden="true" />
          {text.title}
        </h1>
        <p className="mx-auto mt-2 max-w-sm text-muted">{text.text}</p>
      </div>

      <fieldset className={`mt-8 space-y-3 p-4 ${glassCard}`}>
        <legend className="sr-only">{text.legend}</legend>
        {siteLanguages.map(({ id, label, english, hello }) => {
          const selected = language === id
          return (
            <label
              key={id}
              lang={id}
              className={`flex cursor-pointer items-center gap-4 rounded-[24px] border-2 p-4 transition duration-300 hover:-translate-y-0.5 has-focus-visible:ring-2 has-focus-visible:ring-primary ${selected ? 'border-primary bg-primary-soft' : 'border-card-line bg-white hover:border-primary/40'}`}
            >
              <input type="radio" name="language" value={id} checked={selected} onChange={() => setLanguage(id)} className="sr-only" />
              <span
                className={`grid size-12 shrink-0 place-items-center rounded-full text-lg font-bold transition ${selected ? 'animate-pop bg-primary text-white shadow-lg shadow-primary/30' : 'bg-[#f3f5f3] text-muted'}`}
                aria-hidden="true"
              >
                {label[0]}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-bold text-foreground">{label}</span>
                <span className="block text-sm text-muted">
                  {hello}
                  {id !== 'en' && <span lang="en"> · {english}</span>}
                </span>
              </span>
              {selected && (
                <span className="grid size-6 animate-pop place-items-center rounded-full bg-primary text-white">
                  <Check className="size-4" aria-hidden="true" />
                </span>
              )}
            </label>
          )
        })}
      </fieldset>

      <button type="button" onClick={goOn} className={`mt-8 ${primaryButton}`}>
        {text.continue}
      </button>
    </AuthShell>
  )
}

export default LanguagePage
