import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { GoogleIcon } from '../../components/GoogleButton.jsx'
import Logo from '../../components/Logo.jsx'
import PhoneOtpField from '../../components/PhoneOtpField.jsx'
import { completeLogIn, useAccount } from '../../lib/account.js'
import { clearPendingGoogle, pendingGoogle, savePendingGoogle } from '../../lib/google.js'
import { useT } from '../../lib/i18n.js'
import { keepLanguageOnLogIn } from '../../lib/language.js'
import { takeReturnTo } from '../../lib/returnTo.js'
import AuthShell, { glassCard } from './AuthShell.jsx'

// After "Continue with Google" for a Google account that is not linked yet: the mobile number is
// verified once. A number with an account signs in (and is linked); a new number goes on to sign-up.
function GoogleLinkPage() {
  const all = useT()
  const text = all.google
  const account = useAccount()
  const navigate = useNavigate()
  const [google] = useState(pendingGoogle)
  const [phone, setPhone] = useState('')
  const [next, setNext] = useState('/')
  if (account) return <Navigate to={next} replace />

  function handleVerified(verified, data) {
    if (!verified) return
    if (data.access) {
      clearPendingGoogle()
      setNext(takeReturnTo() ?? '/') // before signing in, so the redirect above already has it
      keepLanguageOnLogIn(completeLogIn(data))
      return
    }
    savePendingGoogle({ ...google, verificationToken: data.verificationToken, phone, name: data.name || google.name, expiresIn: data.expiresIn })
    navigate('/signup')
  }

  return (
    <AuthShell back="/login">
      <div className="text-center">
        <Logo className="mx-auto h-14 w-[54px]" />
        <h1 className="mt-5 text-3xl font-bold tracking-tight text-foreground">{text.link.title}</h1>
        <p className="mt-2 text-muted">{text.link.text}</p>
      </div>

      <section className={`mt-8 p-6 sm:p-8 ${glassCard}`}>
        {google ? (
          <>
            <p className="mb-6 flex items-center justify-center gap-2 rounded-full bg-[#f4f6f4] px-4 py-2 text-sm text-foreground">
              <GoogleIcon className="size-4 shrink-0" />
              <span className="truncate">{text.link.account(google.email)}</span>
            </p>
            <PhoneOtpField
              id="google-phone"
              label={all.form.phone}
              t={all.form}
              purpose="google"
              extra={{ googleToken: google.googleToken }}
              phone={phone}
              onPhoneChange={setPhone}
              verified={false}
              onVerified={handleVerified}
              accountMessage={(code) =>
                (code === 'google_expired' && text.link.expired) ||
                (code === 'google_linked' && text.errors.google_linked) ||
                (code === 'phone_registered' && text.link.staffNumber)
              }
            />
          </>
        ) : (
          <div className="text-center">
            <p role="alert" className="text-muted">
              {text.link.expired}
            </p>
            <Link to="/login" className="mt-4 inline-block font-semibold text-accent hover:underline">
              {text.link.startAgain}
            </Link>
          </div>
        )}
      </section>
    </AuthShell>
  )
}

export default GoogleLinkPage
