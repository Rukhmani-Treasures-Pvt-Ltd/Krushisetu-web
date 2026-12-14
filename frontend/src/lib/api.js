// Talks to the Django API. Sends the access token, renews it with the refresh token when it
// expires, and turns failures into ApiError with the server's `code` (e.g. 'otp_wrong').
// Default: /api on the same address as the app (Vite passes it on to Django, see vite.config.js),
// so the site also works from other devices on the network.
const BASE = (import.meta.env.VITE_API_URL ?? '/api').replace(/\/$/, '')

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.detail ?? `Request failed (${status})`)
    this.status = status
    this.body = body ?? {}
    // 'network' when the server could not be reached; field errors come back without a code.
    this.code = this.body.code ?? (status === 0 ? 'network' : status >= 500 ? 'server_error' : 'invalid')
  }
}

// One client per sign-in: the website and the admin panel keep their tokens apart, so signing
// in to one never signs you in or out of the other.
export function createClient(storageKey) {
  const getTokens = () => {
    try {
      return JSON.parse(localStorage.getItem(storageKey))
    } catch {
      return null
    }
  }
  const setTokens = ({ access, refresh }) => localStorage.setItem(storageKey, JSON.stringify({ access, refresh }))
  const clearTokens = () => localStorage.removeItem(storageKey)

  // Called when the session cannot be renewed (refresh token expired or revoked).
  let sessionExpired = () => {}
  const onSessionExpired = (handler) => {
    sessionExpired = handler
  }

  // Several requests may find the access token expired at once; they share one refresh.
  let refreshing = null
  function renewTokens() {
    const refresh = getTokens()?.refresh
    if (!refresh) return Promise.resolve(false)
    refreshing ??= request('/auth/token/refresh/', { method: 'POST', body: { refresh } })
      .then((tokens) => {
        setTokens(tokens)
        return true
      })
      .catch(() => false)
      .finally(() => {
        refreshing = null
      })
    return refreshing
  }

  // api('/auth/me/') or api('/auth/signup/', { method: 'POST', body, auth: false })
  async function api(path, { auth = true, ...options } = {}) {
    if (!auth) return request(path, options)
    try {
      return await request(path, { ...options, token: getTokens()?.access })
    } catch (error) {
      if (error.status !== 401) throw error
      if (!(await renewTokens())) {
        clearTokens()
        sessionExpired()
        throw error
      }
      return request(path, { ...options, token: getTokens()?.access })
    }
  }

  return { api, getTokens, setTokens, clearTokens, onSessionExpired }
}

async function request(path, { method = 'GET', body, token, signal } = {}) {
  let response
  try {
    response = await fetch(BASE + path, {
      method,
      headers: {
        Accept: 'application/json',
        // FormData (photo uploads) sets its own multipart Content-Type.
        ...(body !== undefined && !(body instanceof FormData) && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
      signal,
    })
  } catch (error) {
    // Cancelled on purpose (a newer search replaced this one): let the caller ignore it.
    if (signal?.aborted) throw error
    throw new ApiError(0, { code: 'network', detail: 'Could not reach the server.' })
  }
  const text = await response.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = { detail: text }
  }
  if (!response.ok) throw new ApiError(response.status, data)
  return data
}

// The website's farmer/buyer sign-in.
export const { api, getTokens, setTokens, clearTokens, onSessionExpired } = createClient('krushisetu.auth')
