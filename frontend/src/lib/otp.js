import { api } from './api.js'

// One-time codes come from the Django API, which creates, sends (SMS) and checks them.
// `purpose` is 'signup', 'login' or 'google' (the number added after signing in with Google). While the API runs in debug mode it also returns the code
// as `demoCode`, so it can be shown on screen until SMS is connected.

// Resolves to { ok: true, demoCode, resendIn } or { ok: false, error, retryAfter }.
// error: 'phone_registered' | 'account_not_found' | 'account_inactive' | 'otp_cooldown' | 'otp_send_limit' | 'network' | ...
export async function sendOtp(phone, purpose) {
  try {
    const data = await api('/auth/otp/send/', { method: 'POST', body: { phone, purpose }, auth: false })
    return { ok: true, demoCode: data.demoCode ?? null, resendIn: data.resendIn }
  } catch (error) {
    return { ok: false, error: error.code, retryAfter: error.body.retryAfter }
  }
}

// Resolves to { ok: true, data } or { ok: false, error }.
// data is { verificationToken } for sign-up and { access, refresh, user } for login. For 'google'
// (`extra` = { googleToken }) it is the tokens when the number has an account, else { verificationToken, name }.
// error: 'otp_wrong' | 'otp_expired' | 'otp_too_many_attempts' | 'account_inactive' | 'google_expired' | 'network' | ...
export async function verifyOtp(phone, code, purpose, extra) {
  try {
    const data = await api('/auth/otp/verify/', { method: 'POST', body: { ...extra, phone, code, purpose }, auth: false })
    return { ok: true, data }
  } catch (error) {
    return { ok: false, error: error.code }
  }
}
