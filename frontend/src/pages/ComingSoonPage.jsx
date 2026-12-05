import { Link } from 'react-router'
import { useT } from '../lib/i18n.js'

// Shown for every route that has not been built yet.
function ComingSoonPage() {
  const { comingSoon } = useT()
  return (
    <main className="px-4 py-28 text-center">
      <h1 className="text-3xl font-bold tracking-tight text-foreground">{comingSoon.title}</h1>
      <p className="mt-2 text-muted">{comingSoon.text}</p>
      <Link to="/" className="mt-6 inline-block rounded-2xl bg-primary px-6 py-2.5 text-sm font-semibold text-white">
        {comingSoon.backHome}
      </Link>
    </main>
  )
}

export default ComingSoonPage
