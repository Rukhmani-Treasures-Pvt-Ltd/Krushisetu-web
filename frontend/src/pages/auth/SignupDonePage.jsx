import { Check, Sparkles } from 'lucide-react'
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

function SignupDonePage() {
  const account = useAccount()
  if (!account) return <Navigate to="/signup" replace />

  const { icon: Icon, label } = roles[account.role]
  const { note, action } = nextSteps[account.role]

  return (
    <AuthShell theme={account.role} centered>
      <div className="text-center">
        <span className="mx-auto grid size-24 place-items-center rounded-full bg-primary-soft text-accent">
          <Check className="size-12" aria-hidden="true" />
        </span>
        <h1 className="mt-8 text-3xl font-bold tracking-tight text-foreground">Welcome to KrushiSetu!</h1>
        <p className="mt-3 text-muted">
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
