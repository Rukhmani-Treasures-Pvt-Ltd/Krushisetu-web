import { useState } from 'react'
import { Smartphone, Sparkles } from 'lucide-react'
import { Link, Navigate } from 'react-router'
import Logo from '../../components/Logo.jsx'
import { useAccount } from '../../lib/account.js'
import { useT } from '../../lib/i18n.js'
import AuthShell, { glassCard, primaryButton } from './AuthShell.jsx'

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 fill-current" aria-hidden="true">
      <path d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z" />
    </svg>
  )
}

function LoginPage() {
  const { login: text } = useT()
  const [googleNote, setGoogleNote] = useState(false)
  if (useAccount()) return <Navigate to="/" replace />

  return (
    <AuthShell centered>
      <div className="text-center">
        <Link to="/" aria-label={text.homeLabel} className="inline-block">
          <Logo className="mx-auto h-20 w-[77px] animate-breathe" />
        </Link>
        <h1 className="mt-5 text-3xl font-bold tracking-tight text-foreground">KrushiSetu</h1>
        <p className="mt-1 text-muted">{text.tagline}</p>
      </div>

      <section className={`mt-8 p-8 text-center ${glassCard}`}>
        <h2 className="text-lg font-bold text-foreground">{text.welcome}</h2>
        <p className="mt-2 text-muted">{text.newUser}</p>

        <Link to="/signup" className={`mt-8 ${primaryButton}`}>
          <Sparkles className="size-5" aria-hidden="true" />
          {text.yesNew}
        </Link>
        <Link
          to="/login/phone"
          className="mt-4 flex h-14 w-full items-center justify-center gap-3 rounded-full border-2 border-primary/30 bg-[#f9fdfb] text-lg font-medium text-foreground transition hover:border-primary"
        >
          <Smartphone className="size-5" aria-hidden="true" />
          {text.noOtp}
        </Link>

        <div className="mt-6 flex items-center gap-3 text-xs text-muted">
          <span className="h-px flex-1 bg-card-line" />
          {text.or}
          <span className="h-px flex-1 bg-card-line" />
        </div>
        <button
          type="button"
          onClick={() => setGoogleNote(true)}
          className="mx-auto mt-4 flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-foreground transition hover:bg-primary-soft"
        >
          <GoogleIcon />
          {text.google}
        </button>
        {googleNote && (
          <p role="status" className="mt-3 text-sm text-muted">
            {text.googleNote}
          </p>
        )}
      </section>

      <p className="mt-6 text-center text-sm text-muted">
        {text.agreeStart}{' '}
        <Link to="/terms" className="text-accent hover:underline">
          {text.terms}
        </Link>{' '}
        {text.and}{' '}
        <Link to="/privacy" className="text-accent hover:underline">
          {text.privacy}
        </Link>
        {text.agreeEnd && ` ${text.agreeEnd}`}
      </p>
    </AuthShell>
  )
}

export default LoginPage
