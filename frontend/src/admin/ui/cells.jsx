import { Link } from 'react-router'

// A record id in a table, linked to its page.
export function IdLink({ to, children }) {
  return (
    <Link to={to} className="font-mono text-xs font-semibold text-green-800 hover:underline">
      {children}
    </Link>
  )
}
