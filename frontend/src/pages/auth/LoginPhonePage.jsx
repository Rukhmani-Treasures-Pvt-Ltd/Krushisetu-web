import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import Logo from '../../components/Logo.jsx'
import PhoneOtpField from '../../components/PhoneOtpField.jsx'
import { findAccount, logIn, useAccount } from '../../lib/account.js'
import { toE164 } from '../../lib/phone.js'
import AuthShell from './AuthShell.jsx'
import { signupText } from './signupText.js'

const t = signupText.en

// Existing users log in with their mobile number and a one-time code, every time.
function LoginPhonePage() {
  const navigate = useNavigate()
  const account = useAccount()
  const [phone, setPhone] = useState('')
  if (account) return <Navigate to="/" replace />

  function handleVerified(verified) {
    if (verified && logIn(toE164(phone))) navigate('/', { replace: true })
  }

  return (
    <AuthShell back="/login">
      <div className="text-center">
        <Logo className="mx-auto h-14 w-[54px]" />
        <h1 className="mt-5 text-3xl font-bold tracking-tight text-foreground">Log in</h1>
        <p className="mt-2 text-muted">We'll send a one-time code to your mobile number.</p>
      </div>

      <section className="mt-8 rounded-[32px] border border-card-line bg-white p-6 shadow-lg shadow-black/5 sm:p-8">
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
                No account uses this number.{' '}
                <Link to="/signup" className="font-semibold underline">
                  Create one
                </Link>
              </>
            )
          }
        />
      </section>

      <p className="mt-6 text-center text-sm text-muted">
        New to KrushiSetu?{' '}
        <Link to="/signup" className="font-semibold text-accent hover:underline">
          Create an account
        </Link>
      </p>
    </AuthShell>
  )
}

export default LoginPhonePage
