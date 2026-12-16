import { useState } from 'react'
import { LoaderCircle, Smartphone, Sparkles } from 'lucide-react'
import { Link, Navigate, useNavigate } from 'react-router'
import GoogleButton from '../../components/GoogleButton.jsx'
import Logo from '../../components/Logo.jsx'
import { completeLogIn, signInWithGoogle, useAccount } from '../../lib/account.js'
import { clearPendingGoogle, googleErrorKey, savePendingGoogle, useGoogleClientId } from '../../lib/google.js'
import { useT } from '../../lib/i18n.js'
import { keepLanguageOnLogIn } from '../../lib/language.js'
import { takeReturnTo } from '../../lib/returnTo.js'
import AuthShell, { glassCard, primaryButton } from './AuthShell.jsx'

// "Continue with Google". A linked Google account signs in at once; otherwise the mobile number is
// verified once on /login/google. Hidden when Google sign-in is not set up on the server.
function GoogleSignIn({ text, onTokens }) {
  const t = useT().google
  const clientId = useGoogleClientId()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null) // a key of t.errors

  async function handle(credential) {
    setBusy(true)
    setError(null)
    try {
      const result = await signInWithGoogle(credential)
      if (result.access) {
        clearPendingGoogle()
        onTokens(result)
        return
      }
      savePendingGoogle(result)
      navigate('/login/google')
    } catch (problem) {
      setError(googleErrorKey(problem))
      setBusy(false)
    }
  }

  if (!clientId) return clientId === undefined ? <div className="mt-6 h-[4.25rem]" aria-hidden="true" /> : null
  return (
    <>
      <div className="mt-6 flex items-center gap-3 text-xs text-muted">
        <span className="h-px flex-1 bg-card-line" />
        {text.or}
        <span className="h-px flex-1 bg-card-line" />
      </div>
      <div className="mt-4">
        <GoogleButton clientId={clientId} onCredential={handle} onError={setError} />
      </div>
      {busy && (
        <p role="status" className="mt-3 flex items-center justify-center gap-2 text-sm text-muted">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          {t.signingIn}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {t.errors[error] ?? t.errors.server}
        </p>
      )}
    </>
  )
}

function LoginPage() {
  const { login: text } = useT()
  const [next, setNext] = useState('/')
  // Signed in (also right after Google sign-in here): go home, or back to the crop the visitor tried to open.
  if (useAccount()) return <Navigate to={next} replace />

  function handleTokens(tokens) {
    setNext(takeReturnTo() ?? '/') // before signing in, so the redirect above already has it
    keepLanguageOnLogIn(completeLogIn(tokens))
  }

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

        <GoogleSignIn text={text} onTokens={handleTokens} />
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
