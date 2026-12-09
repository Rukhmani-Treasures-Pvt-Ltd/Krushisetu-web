import { useState } from 'react'
import { Link, Navigate } from 'react-router'
import Logo from '../../components/Logo.jsx'
import PhoneOtpField from '../../components/PhoneOtpField.jsx'
import { completeLogIn, useAccount } from '../../lib/account.js'
import { takeReturnTo } from '../../lib/returnTo.js'
import { useT } from '../../lib/i18n.js'
import { keepLanguageOnLogIn } from '../../lib/language.js'
import AuthShell, { glassCard } from './AuthShell.jsx'

// Existing users log in with their mobile number and a one-time code, every time.
function LoginPhonePage() {
  const all = useT()
  const t = all.form
  const text = all.loginPhone
  const account = useAccount()
  const [phone, setPhone] = useState('')
  const [next, setNext] = useState('/')
  // Signed in (also right after logging in here): go home, or back to the crop the visitor tried to open.
  if (account) return <Navigate to={next} replace />

  // A verified login code comes back with the tokens and the account.
  function handleVerified(verified, tokens) {
    if (!verified) return
    setNext(takeReturnTo() ?? '/') // before signing in, so the redirect above already has it
    keepLanguageOnLogIn(completeLogIn(tokens))
  }

  return (
    <AuthShell back="/login">
      <div className="text-center">
        <Logo className="mx-auto h-14 w-[54px]" />
        <h1 className="mt-5 text-3xl font-bold tracking-tight text-foreground">{text.title}</h1>
        <p className="mt-2 text-muted">{text.text}</p>
      </div>

      <section className={`mt-8 p-6 sm:p-8 ${glassCard}`}>
        <PhoneOtpField
          id="login-phone"
          label={t.phone}
          t={t}
          purpose="login"
          phone={phone}
          onPhoneChange={setPhone}
          verified={false}
          onVerified={handleVerified}
          accountMessage={(code) =>
            code === 'account_not_found' && (
              <>
                {text.noAccount}{' '}
                <Link to="/signup" className="font-semibold underline">
                  {text.createOne}
                </Link>
              </>
            )
          }
        />
      </section>

      <p className="mt-6 text-center text-sm text-muted">
        {text.newHere}{' '}
        <Link to="/signup" className="font-semibold text-accent hover:underline">
          {text.createAccount}
        </Link>
      </p>
    </AuthShell>
  )
}

export default LoginPhonePage
