import { useState } from 'react'
import { ChevronDown, LoaderCircle } from 'lucide-react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { GoogleIcon } from '../../components/GoogleButton.jsx'
import PhoneOtpField from '../../components/PhoneOtpField.jsx'
import PlaceSelect from '../../components/PlaceSelect.jsx'
import { signUp } from '../../lib/account.js'
import { clearPendingGoogle, pendingGoogle } from '../../lib/google.js'
import { findStateIn, stateOptions } from '../../lib/indianStates.js'
import { useT } from '../../lib/i18n.js'
import { setLanguage, useLanguage } from '../../lib/language.js'
import { changePlace } from '../../lib/places.js'
import AuthShell, { glassCard, primaryButton } from './AuthShell.jsx'
import { roles } from './roles.js'
import { languages } from './signupText.js'

const field =
  'h-12 w-full rounded-full border-2 border-[#e5e7e5] bg-[#fafafa] px-5 text-foreground outline-none transition placeholder:text-muted focus:border-primary focus:bg-white disabled:cursor-not-allowed disabled:opacity-50'

const emptyForm = { name: '', phone: '', location: '', state: '', district: '', taluka: '', village: '' }

// Coming from "Continue with Google" (pages/auth/GoogleLinkPage.jsx): the number is already verified
// and the new account will be linked to the Google account.
function googleSignup() {
  const pending = pendingGoogle()
  return pending?.verificationToken ? pending : null
}

function Field({ label, htmlFor, error, children }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-2 block text-sm font-medium text-foreground">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${htmlFor}-error`} className="mt-1.5 pl-5 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}

function SignupFormPage() {
  const { role } = useParams()
  const navigate = useNavigate()
  const [google, setGoogle] = useState(googleSignup)
  const [form, setForm] = useState(() => (google ? { ...emptyForm, name: google.name ?? '', phone: google.phone ?? '' } : emptyForm))
  // Same choice as the header's language picker, so the whole site switches together.
  const language = useLanguage()
  const all = useT()
  const t = all.form
  // Proof from the API that this number was verified with a code; sent with the form.
  const [verificationToken, setVerificationToken] = useState(google?.verificationToken ?? null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const phoneVerified = Boolean(verificationToken)

  if (!Object.hasOwn(roles, role)) return <Navigate to="/signup" replace />

  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value })
  // State, district, taluka, village: changing one empties the ones below it.
  const setPlace = (level) => (value) => setForm((current) => changePlace(current, level, value))
  const required = [form.name.trim(), phoneVerified, form.state, form.district.trim()]
  const doneCount = required.filter(Boolean).length
  const canSubmit = doneCount === required.length && !submitting

  // Fill the state from the location text, e.g. "Nashik, Maharashtra" or "नाशिक, महाराष्ट्र".
  function guessState() {
    if (form.state) return
    const match = findStateIn(form.location)
    if (match) setPlace('state')(match)
  }

  const registered = (
    <>
      {t.alreadyRegistered}{' '}
      <Link to="/login/phone" className="font-semibold underline">
        {t.logInInstead}
      </Link>
    </>
  )

  function forgetGoogle() {
    setGoogle(null)
    clearPendingGoogle()
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!canSubmit) return
    // The phone number comes from the verification token, not from the form.
    const { phone: _phone, ...details } = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()]))
    setSubmitting(true)
    setSubmitError(null)
    try {
      await signUp({ ...details, verificationToken, role, language })
      clearPendingGoogle()
      navigate('/signup/done', { replace: true })
    } catch (error) {
      setSubmitting(false)
      if (error.code === 'verification_expired') {
        setVerificationToken(null)
        forgetGoogle()
        setSubmitError(t.verificationExpired)
      } else if (error.code === 'google_linked') {
        forgetGoogle()
        setSubmitError(all.google.errors.google_linked)
      } else if (error.code === 'phone_registered') {
        setSubmitError(registered)
      } else {
        setSubmitError(error.code === 'network' ? t.network : error.code === 'invalid' ? t.checkDetails : t.serverError)
      }
    }
  }

  return (
    <AuthShell theme={role} back="/signup" backLabel={t.back} step={2}>
      <div lang={language} className="text-center">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-primary-soft text-primary">
          {(() => {
            const Icon = roles[role].icon
            return <Icon className="size-8" aria-hidden="true" />
          })()}
        </span>
        <h1 className="mt-5 text-3xl font-bold tracking-tight text-foreground">{t.title}</h1>
        <p className="mt-2 text-muted">{t.subtitle[role]}</p>
        {google && (
          <p className="mx-auto mt-4 flex max-w-sm items-center justify-center gap-2 rounded-2xl bg-white/80 px-4 py-2 text-sm text-foreground ring-1 ring-card-line">
            <GoogleIcon className="size-4 shrink-0" />
            <span className="min-w-0">{all.google.signup(google.email)}</span>
          </p>
        )}
      </div>

      <form
        lang={language}
        noValidate
        onSubmit={handleSubmit}
        className={`stagger mt-8 space-y-6 p-6 sm:p-8 ${glassCard}`}
      >
        <div aria-live="polite">
          <div className="flex items-center justify-between text-xs">
            <span className={canSubmit ? 'font-semibold text-primary' : 'text-muted'}>
              {canSubmit ? t.allSet : t.progress(doneCount, required.length)}
            </span>
            <span className="font-semibold text-primary tabular-nums">{Math.round((doneCount / required.length) * 100)}%</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-card-line">
            <div
              className="h-full rounded-full bg-linear-to-r from-primary to-accent transition-[width] duration-700 ease-out"
              style={{ width: `${(doneCount / required.length) * 100}%` }}
            />
          </div>
        </div>
        <Field label={t.name} htmlFor="name">
          <input id="name" required autoComplete="name" value={form.name} onChange={set('name')} placeholder={t.namePlaceholder} className={field} />
        </Field>

        <PhoneOtpField
          id="phone"
          label={t.phone}
          t={t}
          purpose="signup"
          phone={form.phone}
          onPhoneChange={(phone) => setForm({ ...form, phone })}
          verified={phoneVerified}
          onVerified={(ok, data) => {
            setVerificationToken(ok ? data.verificationToken : null)
            if (!ok) forgetGoogle() // a different number: a plain sign-up, not linked to Google
            setSubmitError(null)
          }}
          accountMessage={(code) => code === 'phone_registered' && registered}
        />

        <Field label={t.location} htmlFor="location">
          <input id="location" value={form.location} onChange={set('location')} onBlur={guessState} placeholder={t.locationPlaceholder} className={field} />
        </Field>

        <Field label={t.state} htmlFor="state">
          <div className="relative">
            <select
              id="state"
              required
              value={form.state}
              onChange={(event) => setPlace('state')(event.target.value)}
              className={`${field} cursor-pointer appearance-none bg-white pr-12 ${form.state ? '' : 'text-muted'}`}
            >
              <option value="" disabled>
                {t.statePlaceholder}
              </option>
              {stateOptions(all).map(({ value, label }) => (
                <option key={value} value={value} className="text-foreground">
                  {label}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute top-1/2 right-5 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          </div>
        </Field>

        <Field label={t.district} htmlFor="district">
          <PlaceSelect id="district" level="district" place={form} onChange={setPlace('district')} required chevron className={`${field} bg-white`} />
        </Field>

        <div className="grid grid-cols-2 gap-4">
          <Field label={t.taluka} htmlFor="taluka">
            <PlaceSelect id="taluka" level="taluka" place={form} onChange={setPlace('taluka')} chevron className={`${field} bg-white`} />
          </Field>
          <Field label={t.village} htmlFor="village">
            <PlaceSelect id="village" level="village" place={form} onChange={setPlace('village')} chevron className={`${field} bg-white`} />
          </Field>
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-foreground">{t.language}</legend>
          <div className="grid grid-cols-3 gap-3">
            {languages.map(({ id, label }) => (
              <label
                key={id}
                lang={id}
                className={`flex h-11 cursor-pointer items-center justify-center rounded-full text-sm transition has-focus-visible:ring-2 has-focus-visible:ring-primary ${language === id ? 'bg-primary font-medium text-white' : 'bg-[#f4f4f4] text-muted hover:bg-primary-soft'}`}
              >
                <input type="radio" name="language" value={id} checked={language === id} onChange={() => setLanguage(id)} className="sr-only" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <button type="submit" disabled={!canSubmit} className={primaryButton}>
            {submitting && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
            {t.submit}
          </button>
          {submitError && (
            <p role="alert" className="mt-2 text-center text-sm text-red-600">
              {submitError}
            </p>
          )}
          {!phoneVerified && !submitError && <p className="mt-2 text-center text-xs text-muted">{t.verifyFirst}</p>}
        </div>
      </form>
    </AuthShell>
  )
}

export default SignupFormPage
