import { useEffect, useRef, useState } from 'react'
import { BadgeCheck, LoaderCircle } from 'lucide-react'
import { sendOtp, verifyOtp } from '../lib/otp.js'
import { formatPhone, isValidPhone, toE164 } from '../lib/phone.js'
import OtpInput from './OtpInput.jsx'

const RESEND_SECONDS = 30
// API error codes -> keys in the form text (t). Account errors come from `accountMessage`.
const errorText = {
  otp_wrong: 'wrongCode',
  otp_expired: 'expired',
  otp_too_many_attempts: 'tooMany',
  otp_send_limit: 'sendLimit',
  account_inactive: 'inactive',
  network: 'network',
}
const field =
  'h-12 w-full rounded-full border-2 border-[#e5e7e5] bg-[#fafafa] pr-28 pl-14 text-foreground outline-none transition placeholder:text-muted focus:border-primary focus:bg-white'

// Mobile number with "Send OTP", then a code panel. `purpose` is 'signup' or 'login'.
// Calls onVerified(true, data) once the code checks out (data from the API: a verification
// token for sign-up, tokens and the user for login), and onVerified(false) if the number changes.
// `accountMessage(code)` returns what to show for 'phone_registered' / 'account_not_found'.
// `extra` is sent along when checking the code (purpose 'google': { googleToken }).
function PhoneOtpField({ id, label, t, purpose, extra, phone, onPhoneChange, verified, onVerified, accountMessage }) {
  const [status, setStatus] = useState('idle') // idle | sending | sent | verifying
  const [code, setCode] = useState('')
  const [error, setError] = useState(null)
  const [demoCode, setDemoCode] = useState(null)
  const [cooldown, setCooldown] = useState(0)
  const [shakes, setShakes] = useState(0)
  const request = useRef(0)

  useEffect(() => {
    if (!cooldown) return
    const timer = setTimeout(() => setCooldown((seconds) => seconds - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  const messageFor = (error, retryAfter) =>
    accountMessage?.(error) || (error === 'otp_cooldown' ? t.cooldown(retryAfter) : t[errorText[error]] ?? t.serverError)

  function reset() {
    request.current += 1
    setStatus('idle')
    setCode('')
    setError(null)
    setDemoCode(null)
    setCooldown(0)
  }

  function handlePhoneChange(event) {
    onPhoneChange(formatPhone(event.target.value))
    if (status !== 'idle' || error || verified) {
      reset()
      if (verified) onVerified(false)
    }
  }

  async function send() {
    if (!isValidPhone(phone)) return setError(t.phoneError)

    const ticket = ++request.current
    const wasOpen = status === 'sent'
    setError(null)
    setCode('')
    setStatus('sending')
    const result = await sendOtp(toE164(phone), purpose)
    if (ticket !== request.current) return
    if (result.ok) {
      setDemoCode(result.demoCode)
      setStatus('sent')
      setCooldown(result.resendIn ?? RESEND_SECONDS)
      return
    }
    setError(messageFor(result.error, result.retryAfter))
    if (result.error === 'otp_cooldown') {
      // A code was sent moments ago (e.g. before a page reload): let them type it.
      setStatus('sent')
      setCooldown(result.retryAfter)
    } else {
      setStatus(wasOpen ? 'sent' : 'idle')
    }
  }

  async function verify(value) {
    const ticket = ++request.current
    setStatus('verifying')
    setError(null)
    const result = await verifyOtp(toE164(phone), value, purpose, extra)
    if (ticket !== request.current) return
    if (result.ok) {
      reset()
      onVerified(true, result.data)
      return
    }
    setStatus('sent')
    setCode('')
    setError(messageFor(result.error))
    setShakes((count) => count + 1)
    if (result.error !== 'otp_wrong' && result.error !== 'network') {
      setDemoCode(null)
      setCooldown(0)
    }
  }

  function handleCodeChange(value) {
    setCode(value)
    if (value.length === 6) verify(value)
  }

  const codePanelOpen = status === 'sent' || status === 'verifying'

  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-medium text-foreground">
        {label}
      </label>
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-5 -translate-y-1/2 text-foreground">+91</span>
        <input
          id={id}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          required
          aria-invalid={Boolean(error) && !codePanelOpen}
          aria-describedby={`${id}-status`}
          value={phone}
          onChange={handlePhoneChange}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !verified && status === 'idle') {
              event.preventDefault()
              send()
            }
          }}
          placeholder={t.phonePlaceholder}
          className={`${field} ${verified ? 'border-primary/60 bg-white shadow-md shadow-primary/10' : ''}`}
        />
        <div className="absolute inset-y-0 right-1.5 flex items-center">
          {verified ? (
            <span className="flex animate-pop items-center gap-1 pr-3 text-sm font-semibold text-primary">
              <BadgeCheck className="size-4" aria-hidden="true" />
              {t.verified}
            </span>
          ) : (
            <button
              type="button"
              onClick={send}
              disabled={status === 'sending' || codePanelOpen}
              className="shine flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-white transition hover:bg-primary/90 disabled:bg-primary/40"
            >
              {status === 'sending' && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
              {t.sendOtp}
            </button>
          )}
        </div>
      </div>

      <div id={`${id}-status`} aria-live="polite">
        {error && !codePanelOpen && <p className="mt-1.5 pl-5 text-xs text-red-600">{error}</p>}

        {codePanelOpen && (
          <div className="mt-3 animate-fade-up rounded-3xl bg-primary-soft/60 p-4">
            <p className="text-sm text-foreground">
              {t.otpSent(phone)}{' '}
              <button type="button" onClick={reset} className="font-semibold text-primary hover:underline">
                {t.change}
              </button>
            </p>

            {demoCode && (
              <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {t.demo} <strong className="font-mono text-sm tracking-widest">{demoCode}</strong>
              </p>
            )}

            <div key={shakes} className={`mt-3 ${shakes ? 'animate-shake' : ''}`}>
              <OtpInput label={t.otpLabel} value={code} onChange={handleCodeChange} disabled={status === 'verifying'} />
            </div>

            {error && <p className="mt-2 text-xs text-red-600">{error}</p>}

            <div className="mt-3 flex items-center justify-between gap-3 text-sm">
              {cooldown > 0 ? (
                <span className="flex items-center gap-2 text-muted">
                  <svg viewBox="0 0 20 20" className="size-5 -rotate-90" aria-hidden="true">
                    <circle cx="10" cy="10" r="8" fill="none" strokeWidth="2" className="stroke-card-line" />
                    <circle
                      cx="10"
                      cy="10"
                      r="8"
                      fill="none"
                      strokeWidth="2"
                      strokeLinecap="round"
                      pathLength="1"
                      strokeDasharray="1"
                      strokeDashoffset={1 - cooldown / RESEND_SECONDS}
                      className="stroke-primary transition-[stroke-dashoffset] duration-1000 ease-linear"
                    />
                  </svg>
                  {t.resendIn(cooldown)}
                </span>
              ) : (
                <button type="button" onClick={send} className="font-semibold text-primary hover:underline">
                  {t.resend}
                </button>
              )}
              <button
                type="button"
                onClick={() => verify(code)}
                disabled={code.length < 6 || status === 'verifying'}
                className="flex h-9 items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-semibold text-white transition hover:bg-primary/90 disabled:bg-primary/40"
              >
                {status === 'verifying' && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
                {t.verify}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default PhoneOtpField
