import { useState } from 'react'
import { Smartphone, Sparkles } from 'lucide-react'
import { Link, Navigate } from 'react-router'
import Logo from '../../components/Logo.jsx'
import { useAccount } from '../../lib/account.js'
import AuthShell, { primaryButton } from './AuthShell.jsx'

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 fill-current" aria-hidden="true">
      <path d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z" />
    </svg>
  )
}

function LoginPage() {
  const [googleNote, setGoogleNote] = useState(false)
  if (useAccount()) return <Navigate to="/" replace />

  return (
    <AuthShell centered>
      <div className="text-center">
        <Link to="/" aria-label="Krushisetu home" className="inline-block">
          <Logo className="mx-auto h-20 w-[77px]" />
        </Link>
        <h1 className="mt-5 text-3xl font-bold tracking-tight text-foreground">KrushiSetu</h1>
        <p className="mt-1 text-muted">India's Trusted Agri Bridge</p>
      </div>

      <section className="mt-8 rounded-[32px] border border-card-line bg-white p-8 text-center shadow-lg shadow-black/5">
        <h2 className="text-lg font-bold text-foreground">Welcome!</h2>
        <p className="mt-2 text-muted">Are you a new user?</p>

        <Link to="/signup" className={`mt-8 ${primaryButton}`}>
          <Sparkles className="size-5" aria-hidden="true" />
          Yes, I'm New
        </Link>
        <Link
          to="/login/phone"
          className="mt-4 flex h-14 w-full items-center justify-center gap-3 rounded-full border-2 border-primary/30 bg-[#f9fdfb] text-lg font-medium text-foreground transition hover:border-primary"
        >
          <Smartphone className="size-5" aria-hidden="true" />
          No, Log in with OTP
        </Link>

        <div className="mt-6 flex items-center gap-3 text-xs text-muted">
          <span className="h-px flex-1 bg-card-line" />
          or
          <span className="h-px flex-1 bg-card-line" />
        </div>
        <button
          type="button"
          onClick={() => setGoogleNote(true)}
          className="mx-auto mt-4 flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-foreground transition hover:bg-primary-soft"
        >
          <GoogleIcon />
          Continue with Google
        </button>
        {googleNote && (
          <p role="status" className="mt-3 text-sm text-muted">
            Google sign-in will work once the backend is connected.
          </p>
        )}
      </section>

      <p className="mt-6 text-center text-sm text-muted">
        By continuing, you agree to our{' '}
        <Link to="/terms" className="text-accent hover:underline">
          Terms
        </Link>{' '}
        and{' '}
        <Link to="/privacy" className="text-accent hover:underline">
          Privacy Policy
        </Link>
      </p>
    </AuthShell>
  )
}

export default LoginPage
