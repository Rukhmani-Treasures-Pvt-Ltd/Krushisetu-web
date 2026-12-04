import { Link } from 'react-router'

// Shown for every route that has not been built yet.
function ComingSoonPage() {
  return (
    <main className="px-4 py-28 text-center">
      <h1 className="text-3xl font-bold tracking-tight text-foreground">Coming soon</h1>
      <p className="mt-2 text-muted">This page isn't ready yet.</p>
      <Link to="/" className="mt-6 inline-block rounded-2xl bg-primary px-6 py-2.5 text-sm font-semibold text-white">
        Back to home
      </Link>
    </main>
  )
}

export default ComingSoonPage
