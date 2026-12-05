import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router'
import { useT } from '../../lib/i18n.js'

export const primaryButton =
  'shine flex h-14 w-full items-center justify-center gap-3 rounded-full bg-primary text-lg font-medium text-white shadow-lg shadow-black/10 transition duration-300 hover:-translate-y-0.5 hover:bg-primary/90 hover:shadow-xl hover:shadow-primary/20 active:translate-y-0 disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-primary/50 disabled:shadow-none'

// Frosted-glass card used on the sign-up and login screens.
export const glassCard = 'rounded-[32px] border border-white/70 bg-white/80 shadow-xl shadow-black/5 ring-1 ring-card-line backdrop-blur-xl'

// Page frame for the sign-up screens: animated backdrop, optional back link and step progress.
function AuthShell({ theme, back, backLabel, step, centered = false, width = 'max-w-md', children }) {
  const t = useT()
  return (
    <div
      className={`${theme === 'buyer' ? 'theme-buyer' : ''} relative isolate flex min-h-svh overflow-hidden px-4 py-10 transition-colors ${centered ? 'items-center' : ''}`}
    >
      <div className="pointer-events-none absolute inset-0 -z-20" aria-hidden="true">
        <div className="absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black_15%,transparent_70%)] bg-[radial-gradient(#dfe5df_1px,transparent_1px)] [background-size:22px_22px]" />
        <div className="absolute -top-24 -left-24 size-96 animate-float rounded-full bg-primary/10 blur-3xl transition-colors duration-500" />
        <div className="absolute -right-24 -bottom-24 size-96 animate-float rounded-full bg-accent/15 blur-3xl transition-colors duration-500 [animation-delay:-8s]" />
        <div className="absolute top-1/3 left-1/2 size-72 animate-float rounded-full bg-amber-200/25 blur-3xl [animation-delay:-4s]" />
        <div className="absolute top-0 left-1/2 h-80 w-[48rem] max-w-full -translate-x-1/2 bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--color-primary)_9%,transparent),transparent)] transition-colors duration-500" />
      </div>

      <main className={`mx-auto w-full animate-fade-up ${width}`}>
        {(back || step) && (
          <div className="mb-8 flex items-center justify-between gap-4">
            {back ? (
              <Link to={back} className="group flex items-center gap-2 text-muted transition hover:text-foreground">
                <ArrowLeft className="size-4 transition duration-300 group-hover:-translate-x-1" aria-hidden="true" />
                {backLabel ?? t.common.back}
              </Link>
            ) : (
              <span />
            )}
            {step && (
              <div className="flex items-center gap-2 text-xs text-muted">
                <span>{t.auth.step(step, 2)}</span>
                <span className="relative h-1.5 w-[52px] overflow-hidden rounded-full bg-card-line" aria-hidden="true">
                  <span
                    className="absolute inset-y-0 left-0 origin-left animate-[grow-bar_0.8s_cubic-bezier(0.2,0.7,0.2,1)_both] rounded-full bg-linear-to-r from-primary to-accent"
                    style={{ width: `${(step / 2) * 100}%` }}
                  />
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
