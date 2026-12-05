const formats = new Map()
const sizes = [
  ['year', 31536000],
  ['month', 2592000],
  ['week', 604800],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
]

// "2 hours ago", "yesterday", "just now", in the given locale.
export function timeAgo(date, locale = 'en-IN') {
  if (!formats.has(locale)) formats.set(locale, new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }))
  const format = formats.get(locale)
  const seconds = (Date.now() - new Date(date).getTime()) / 1000
  for (const [unit, size] of sizes) {
    if (seconds >= size) return format.format(-Math.floor(seconds / size), unit)
  }
  return format.format(0, 'second')
}
