// DEMO ONLY. There is no SMS service yet, so codes are made in the browser and shown
// on screen. Replace sendOtp/verifyOtp with calls to the backend, which must create,
// send and check the code itself: a code made in the browser proves nothing.
export const OTP_IS_DEMO = true

const CODE_LIFETIME = 5 * 60 * 1000
const MAX_ATTEMPTS = 5
const pending = new Map()
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export async function sendOtp(phone) {
  await wait(700)
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0')
  pending.set(phone, { code, expires: Date.now() + CODE_LIFETIME, attempts: 0 })
  return { demoCode: code }
}

// Resolves to { ok: true } or { ok: false, error: 'wrongCode' | 'expired' | 'tooMany' }.
export async function verifyOtp(phone, code) {
  await wait(500)
  const entry = pending.get(phone)
  if (!entry || Date.now() > entry.expires) {
    pending.delete(phone)
    return { ok: false, error: 'expired' }
  }
  entry.attempts += 1
  if (entry.code === code) {
    pending.delete(phone)
    return { ok: true }
  }
  if (entry.attempts >= MAX_ATTEMPTS) {
    pending.delete(phone)
    return { ok: false, error: 'tooMany' }
  }
  return { ok: false, error: 'wrongCode' }
}
