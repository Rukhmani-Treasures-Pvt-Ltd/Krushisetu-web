import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router'

export const primaryButton =
  'flex h-14 w-full items-center justify-center gap-3 rounded-full bg-primary text-lg font-medium text-white shadow-lg shadow-black/10 transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-primary/50 disabled:shadow-none'

// Page frame for the sign-up screens: optional back link and step progress.
function AuthShell({ theme, back, backLabel = 'Back', step, centered = false, width = 'max-w-md', children }) {
  return (
    <div className={`${theme === 'buyer' ? 'theme-buyer' : ''} flex min-h-svh px-4 py-10 transition-colors ${centered ? 'items-center' : ''}`}>
      <main className={`mx-auto w-full ${width}`}>
        {(back || step) && (
          <div className="mb-8 flex items-center justify-between gap-4">
            {back ? (
              <Link to={back} className="flex items-center gap-2 text-muted transition hover:text-foreground">
                <ArrowLeft className="size-4" aria-hidden="true" />
                {backLabel}
              </Link>
            ) : (
              <span />
            )}
            {step && (
              <div className="flex items-center gap-2 text-xs text-muted">
                <span>
                  Step {step} of 2
                </span>
                <span className="flex gap-1" aria-hidden="true">
                  {[1, 2].map((n) => (
                    <span key={n} className={`h-1.5 w-6 rounded-full ${n <= step ? 'bg-primary' : 'bg-card-line'}`} />
                  ))}
                </span>
              </div>
            )}
          </div>
        )}
        {children}
      </main>
    </div>
  )
}

export default AuthShell
