import { useState } from 'react'
import { Camera, ChevronRight, LoaderCircle } from 'lucide-react'
import { Link } from 'react-router'
import { linkGoogle, removeProfilePhoto, saveProfile, saveProfilePhoto, unlinkGoogle } from '../lib/account.js'
import { googleErrorKey, useGoogleClientId } from '../lib/google.js'
import { compressPhoto, isPhoto } from '../lib/images.js'
import { stateOptions } from '../lib/indianStates.js'
import { setLanguage, siteLanguages, storedLanguage } from '../lib/language.js'
import { changePlace } from '../lib/places.js'
import Avatar from './Avatar.jsx'
import GoogleButton, { GoogleIcon } from './GoogleButton.jsx'
import PlaceSelect from './PlaceSelect.jsx'

// Pieces shared by the farmer and buyer profile pages.
export const card = 'rounded-[32px] bg-white shadow-sm ring-1 ring-card-line'
const field =
  'h-12 w-full rounded-full border-2 border-card-line bg-white px-5 text-foreground outline-none transition placeholder:text-muted focus:border-primary'
const fieldLabel = 'mb-1.5 block text-sm font-medium text-foreground'

export function OptionList({ title, options }) {
  return (
    <section className={`${card} p-2`} aria-label={title}>
      <h2 className="px-4 pt-3 pb-1 text-xs font-semibold tracking-wide text-muted uppercase">{title}</h2>
      <ul>
        {options.map(({ label, href, icon: Icon, color }) => {
          const content = (
            <>
              <span className={`grid size-9 shrink-0 place-items-center rounded-full ${color}`}>
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <span className="flex-1 font-medium text-foreground">{label}</span>
              <ChevronRight className="size-4 text-muted transition group-hover:translate-x-0.5" aria-hidden="true" />
            </>
          )
          const className = 'group flex items-center gap-3 rounded-2xl px-4 py-3 transition hover:bg-primary-soft/40'
          return (
            <li key={href}>
              {href.startsWith('mailto:') ? (
                <a href={href} className={className}>
                  {content}
                </a>
              ) : (
                <Link to={href} className={className}>
                  {content}
                </Link>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// Sign in with Google: link a Google account (then no OTP is needed to log in), or unlink it.
// Hidden when Google sign-in is not set up and nothing is linked.
export function GoogleCard({ t, account }) {
  const text = t.google
  const clientId = useGoogleClientId()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null) // { ok, text }

  async function run(action, done) {
    setBusy(true)
    setNote(null)
    try {
      await action()
      setNote({ ok: true, text: done })
    } catch (problem) {
      setNote({ ok: false, text: text.errors[googleErrorKey(problem)] ?? text.errors.server })
    } finally {
      setBusy(false)
    }
  }

  if (!clientId && !account.googleEmail) return null
  return (
    <section className={`${card} p-5 text-left`} aria-labelledby="google-card-title">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#f4f6f4]">
          <GoogleIcon />
        </span>
        <div className="min-w-0">
          <h2 id="google-card-title" className="font-semibold text-foreground">
            {text.card.title}
          </h2>
          <p className="mt-0.5 text-sm break-words text-muted">{account.googleEmail ? text.card.linked(account.googleEmail) : text.card.notLinked}</p>
        </div>
      </div>
      {account.googleEmail ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => run(unlinkGoogle, text.card.unlinked)}
          className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-full border-2 border-card-line text-sm font-medium text-foreground transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
        >
          {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
          {text.card.unlink}
        </button>
      ) : (
        clientId && (
          <div className="mt-4">
            <GoogleButton
              clientId={clientId}
              onCredential={(credential) => run(() => linkGoogle(credential), text.card.done)}
              onError={() => setNote({ ok: false, text: text.errors.script })}
            />
          </div>
        )
      )}
      {note && (
        <p role={note.ok ? 'status' : 'alert'} className={`mt-3 text-sm ${note.ok ? 'text-primary' : 'text-red-600'}`}>
          {note.text}
        </p>
      )}
    </section>
  )
}

export function PhotoPicker({ t, account }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null) // a key of t.profile / t.sell

  async function choose(file) {
    if (!file) return
    if (!isPhoto(file)) return setError('choosePhoto')
    setBusy(true)
    setError(null)
    try {
      const { blob } = await compressPhoto(file, 800)
      await saveProfilePhoto(blob)
    } catch (problem) {
      setError(problem.code === 'photo_invalid' || !problem.code ? 'photoError' : 'photoUpload')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col items-center">
      <div className="relative">
        <Avatar account={account} className="size-28 text-4xl ring-4 ring-white shadow-lg" />
        <label
          title={t.profile.changePhoto}
          className="absolute right-0 bottom-0 grid size-9 cursor-pointer place-items-center rounded-full bg-primary text-white shadow-md ring-4 ring-white transition hover:scale-110 focus-within:ring-primary/40"
        >
          {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Camera className="size-4" aria-hidden="true" />}
          <span className="sr-only">{t.profile.changePhoto}</span>
          <input
            type="file"
            accept="image/*,.heic,.heif"
            disabled={busy}
            onChange={(event) => {
              choose(event.target.files[0])
              event.target.value = ''
            }}
            className="sr-only"
          />
        </label>
      </div>
      {account.photo && (
        <button type="button" onClick={() => removeProfilePhoto().catch(() => setError('photoUpload'))} className="mt-3 text-xs font-medium text-muted transition hover:text-red-600">
          {t.profile.removePhoto}
        </button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-center text-xs text-red-600">
          {t.profile[error] ?? t.sell[error]}
        </p>
      )}
    </div>
  )
}

export function DetailsForm({ t, account, onDone }) {
  const [form, setForm] = useState({
    name: account.name ?? '',
    village: account.village ?? '',
    taluka: account.taluka ?? '',
    district: account.district ?? '',
    state: account.state ?? '',
    language: storedLanguage(),
  })
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value })
  const setPlace = (level) => (value) => setForm((current) => changePlace(current, level, value))
  const valid = form.name.trim() && form.state && form.district.trim()

  async function save(event) {
    event.preventDefault()
    if (!valid || saving) return
    const details = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()]))
    setSaving(true)
    setFailed(false)
    try {
      await saveProfile(details) // name, place and language are saved on the server
    } catch {
      setSaving(false)
      return setFailed(true)
    }
    setLanguage(details.language) // the one site language, same as the header picker
    onDone()
  }

  return (
    <form onSubmit={save} className="mt-6 animate-fade-up space-y-4 text-left">
      <div>
        <label htmlFor="p-name" className={fieldLabel}>
          {t.profile.fullName}
        </label>
        <input id="p-name" required autoComplete="name" value={form.name} onChange={set('name')} className={field} />
      </div>
      <div>
        <label htmlFor="p-state" className={fieldLabel}>
          {t.profile.state}
        </label>
        <select id="p-state" required value={form.state} onChange={(event) => setPlace('state')(event.target.value)} className={`${field} cursor-pointer`}>
          <option value="">{t.profile.selectState}</option>
          {stateOptions(t).map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="p-district" className={fieldLabel}>
          {t.profile.district}
        </label>
        <PlaceSelect id="p-district" level="district" place={form} onChange={setPlace('district')} required className={field} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="p-taluka" className={fieldLabel}>
            {t.profile.taluka}
          </label>
          <PlaceSelect id="p-taluka" level="taluka" place={form} onChange={setPlace('taluka')} className={field} />
        </div>
        <div>
          <label htmlFor="p-village" className={fieldLabel}>
            {t.profile.village}
          </label>
          <PlaceSelect id="p-village" level="village" place={form} onChange={setPlace('village')} className={field} />
        </div>
      </div>
      <div>
        <label htmlFor="p-language" className={fieldLabel}>
          {t.profile.language}
        </label>
        <select id="p-language" value={form.language} onChange={set('language')} className={`${field} cursor-pointer`}>
          {siteLanguages.map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {failed && (
        <p role="alert" className="text-sm text-red-600">
          {t.profile.saveError}
        </p>
      )}
      <div className="flex gap-3 pt-1">
        <button
          type="button"
          onClick={onDone}
          className="h-11 flex-1 rounded-full border-2 border-primary/20 font-medium text-foreground transition hover:border-primary/50"
        >
          {t.common.cancel}
        </button>
        <button
          type="submit"
          disabled={!valid || saving}
          className="shine h-11 flex-1 rounded-full bg-primary font-medium text-white shadow-md shadow-primary/20 transition hover:bg-primary/90 disabled:bg-primary/50 disabled:shadow-none"
        >
          {t.common.save}
        </button>
      </div>
    </form>
  )
}
