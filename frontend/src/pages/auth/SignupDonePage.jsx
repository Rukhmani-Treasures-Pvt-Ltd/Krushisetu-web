import { Sparkles } from 'lucide-react'
import { Link, Navigate } from 'react-router'
import { useAccount } from '../../lib/account.js'
import AuthShell, { primaryButton } from './AuthShell.jsx'
import { roles } from './roles.js'

const nextSteps = {
  farmer: {
    note: 'As a farmer, you can sell your crops and earn carbon credits!',
    action: { label: 'List your first crop', to: '/sell' },
  },
  buyer: {
    note: 'As a buyer, you can contact farmers directly and save your favourite listings.',
    action: { label: 'Browse listings', to: '/explore' },
  },
}

const confettiColors = ['bg-primary', 'bg-accent', 'bg-amber-400', 'bg-carbon', 'bg-lang']

// A one-off burst of little pieces around the check mark.
function Confetti() {
  return Array.from({ length: 16 }, (_, i) => {
    const angle = (i / 16) * Math.PI * 2
    const distance = 70 + (i % 3) * 22
    return (
      <span
        key={i}
        aria-hidden="true"
        className={`absolute top-1/2 left-1/2 h-2.5 w-1.5 rounded-sm opacity-0 ${confettiColors[i % confettiColors.length]}`}
        style={{
          '--x': `${Math.cos(angle) * distance}px`,
          '--y': `${Math.sin(angle) * distance}px`,
          '--r': `${(i % 2 ? 1 : -1) * (180 + i * 20)}deg`,
          animation: `confetti 1.1s ${0.25 + (i % 4) * 0.04}s cubic-bezier(0.2, 0.7, 0.3, 1) both`,
        }}
      />
    )
  })
}

function SignupDonePage() {
  const account = useAccount()
  if (!account) return <Navigate to="/signup" replace />

  const { icon: Icon, label } = roles[account.role]
  const { note, action } = nextSteps[account.role]

  return (
    <AuthShell theme={account.role} centered>
      <div className="text-center">
        <div className="relative mx-auto size-24">
          <span className="absolute inset-0 animate-ping rounded-full bg-primary/20 [animation-iteration-count:2]" aria-hidden="true" />
          <span className="relative grid size-24 place-items-center rounded-full bg-primary-soft text-accent">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="size-12" aria-hidden="true">
              <path d="M5 12.5l4.5 4.5L19 7.5" pathLength="1" className="animate-[draw_0.6s_0.3s_ease-out_forwards] [stroke-dasharray:1] [stroke-dashoffset:1]" />
            </svg>
          </span>
          <Confetti />
        </div>
        <h1 className="mt-8 animate-fade-up text-3xl font-bold tracking-tight text-foreground [animation-delay:250ms] [animation-fill-mode:both]">Welcome to KrushiSetu!</h1>
        <p className="mt-3 animate-fade-up text-muted [animation-delay:350ms] [animation-fill-mode:both]">
          {account.name}, your account has been created successfully as a <span className="font-medium text-accent">{label}</span>
        </p>
      </div>

      <div className="mt-8 rounded-[32px] border border-primary/20 bg-primary-soft/60 px-6 py-5 text-center text-foreground">
        <Icon className="mx-auto size-8 text-primary" aria-hidden="true" />
        <p className="mt-3 text-sm">{note}</p>
        <Link to={action.to} className="mt-2 inline-block text-sm font-semibold text-primary underline-offset-4 hover:underline">
          {action.label} →
        </Link>
      </div>

      <Link to="/" className={`mt-8 ${primaryButton}`}>
        <Sparkles className="size-5" aria-hidden="true" />
        Go to Home
      </Link>
    </AuthShell>
  )
}

export default SignupDonePage
