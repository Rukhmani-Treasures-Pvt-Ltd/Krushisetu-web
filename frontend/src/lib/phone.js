// Indian mobile numbers, shown as "98765 43210" and stored as "+919876543210".
export function formatPhone(value) {
  const digits = value.replace(/\D/g, '').replace(/^91(?=\d{10})/, '').slice(0, 10)
  return digits.length > 5 ? `${digits.slice(0, 5)} ${digits.slice(5)}` : digits
}

export const isValidPhone = (phone) => /^[6-9]\d{9}$/.test(phone.replace(/\s/g, ''))

export const toE164 = (phone) => `+91${phone.replace(/\s/g, '')}`
