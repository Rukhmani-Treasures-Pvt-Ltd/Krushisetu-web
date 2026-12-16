import { useEffect, useState } from 'react'
import { api } from './api.js'

// Sign in with Google. Google's button (components/GoogleButton.jsx) gives the page an ID token;
// the server checks it (/api/auth/google/). The OAuth Client ID comes from the server, so it is set
// in one place (backend .env, GOOGLE_CLIENT_ID); null means Google sign-in is not set up.

let config = null
function loadClientId() {
  config ??= api('/auth/config/', { auth: false })
    .then((data) => data.googleClientId ?? null)
    .catch((error) => {
      config = null // try again next time
      throw error
    })
  return config
}

// undefined while loading, then the client ID, or null (not set up, or the server could not be reached).
export function useGoogleClientId() {
  const [clientId, setClientId] = useState(undefined)
  useEffect(() => {
    let live = true
    loadClientId().then(
      (id) => live && setClientId(id),
      () => live && setClientId(null),
    )
    return () => {
      live = false
    }
  }, [])
  return clientId
}

let script = null
// Loads Google Identity Services once. Resolves to window.google.accounts.id.
export function loadGoogleScript() {
  script ??= new Promise((resolve, reject) => {
    const tag = document.createElement('script')
    tag.src = 'https://accounts.google.com/gsi/client'
    tag.async = true
    tag.onload = () => (window.google?.accounts?.id ? resolve(window.google.accounts.id) : reject(new Error('Google sign-in did not load')))
    tag.onerror = () => {
      script = null
      tag.remove()
      reject(new Error('Google sign-in did not load'))
    }
    document.head.append(tag)
  })
  return script
}

// The Google step in progress, kept for this tab while the mobile number is verified and the
// sign-up form is filled in: { googleToken, email, name } and, for a new number, { verificationToken, phone }.
const PENDING = 'krushisetu.google'

export function savePendingGoogle(data) {
  const until = Date.now() + (data.expiresIn ?? 900) * 1000
  sessionStorage.setItem(PENDING, JSON.stringify({ ...data, until }))
}

export function pendingGoogle() {
  try {
    const data = JSON.parse(sessionStorage.getItem(PENDING))
    if (data && data.until > Date.now()) return data
  } catch {
    // ignore a damaged value
  }
  sessionStorage.removeItem(PENDING)
  return null
}

export function clearPendingGoogle() {
  sessionStorage.removeItem(PENDING)
}

// An API error code -> a key of t.google.errors.
export function googleErrorKey(error) {
  if (error?.code === 'network') return 'network'
  return error?.code && error.code !== 'invalid' && error.code !== 'server_error' ? error.code : 'server'
}
