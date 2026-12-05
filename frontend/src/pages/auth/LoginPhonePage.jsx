import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import Logo from '../../components/Logo.jsx'
import PhoneOtpField from '../../components/PhoneOtpField.jsx'
import { findAccount, logIn, useAccount } from '../../lib/account.js'
import { useT } from '../../lib/i18n.js'
import { keepLanguageOnLogIn } from '../../lib/language.js'
import { toE164 } from '../../lib/phone.js'
import AuthShell, { glassCard } from './AuthShell.jsx'

// Existing users log in with their mobile number and a one-time code, every time.
function LoginPhonePage() {
  const all = useT()
  const t = all.form
  const text = all.loginPhone
  const navigate = useNavigate()
  const account = useAccount()
  const [phone, setPhone] = useState('')
  if (account) return <Navigate to="/" replace />

  function handleVerified(verified) {
    const number = toE164(phone)
    if (verified && logIn(number)) {
      keepLanguageOnLogIn(findAccount(number))
      navigate('/', { replace: true })
    }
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
          phone={phone}
          onPhoneChange={setPhone}
          verified={false}
          onVerified={handleVerified}
          precheck={(number) =>
            !findAccount(number) && (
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
