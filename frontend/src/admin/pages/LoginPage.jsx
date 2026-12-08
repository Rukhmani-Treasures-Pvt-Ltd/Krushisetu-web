import { useState } from 'react'
import { Eye, EyeOff, Info, LogIn } from 'lucide-react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import Logo from '../../components/Logo.jsx'
import { adminLogIn, DEMO_PASSWORD, useAdmin } from '../lib/session.js'
import { Button } from '../ui/basics.jsx'
import { Field, Input } from '../ui/Form.jsx'

export default function LoginPage() {
  const admin = useAdmin()
  const navigate = useNavigate()
  const { state } = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  if (admin) return <Navigate to={state?.from ?? '/admin'} replace />

  function submit(event) {
    event.preventDefault()
    const problem = adminLogIn(email, password)
    if (problem) return setError(problem)
    navigate(state?.from ?? '/admin', { replace: true })
  }

  return (
    <main className="grid min-h-svh font-body lg:grid-cols-2">
      <section
        className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0b3d20] via-[#11592f] to-[#0b3d20] p-12 text-white lg:flex"
        style={{ '--color-foreground': '#dcfce7', '--color-accent': '#facc15' }}
      >
        <div className="flex items-center gap-3">
          <Logo className="size-12" />
          <div>
            <p className="font-heading text-2xl font-bold">KrushiSetu</p>
            <p className="text-sm text-green-100/80">Connecting Farmers to Better Opportunities</p>
          </div>
        </div>
        <div>
          <h1 className="font-heading text-4xl leading-tight font-bold">
            Admin Panel
            <br />
            <span className="text-green-300">Better Farmers, Better Markets.</span>
          </h1>
          <p className="mt-4 max-w-md text-green-50/80">Manage farmers, buyers, crop listings, connections, plans and payments from one place.</p>
        </div>
        <p className="text-sm text-green-100/70">Empowering Farmers · Enabling Markets · Growing Together</p>
      </section>

      <section className="flex items-center justify-center bg-[#f4f7f4] px-4 py-12">
        <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-gray-200 bg-white p-7 shadow-sm" noValidate>
          <div className="mb-6 flex items-center gap-2 lg:hidden" style={{ '--color-foreground': '#14532d', '--color-accent': '#16a249' }}>
            <Logo className="size-9" />
            <p className="font-heading text-xl font-bold text-green-900">KrushiSetu</p>
          </div>
          <h2 className="font-heading text-2xl font-bold text-gray-900">Sign in</h2>
          <p className="mt-1 mb-6 text-sm text-gray-500">Staff and admin accounts only.</p>
          <div className="space-y-4">
            <Field label="Email" required>
              {({ id }) => <Input id={id} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@krushisetu.in" required />}
            </Field>
            <Field label="Password" required>
              {({ id }) => (
                <span className="relative block">
                  <Input id={id} type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="pr-10" required />
                  <button
                    type="button"
                    onClick={() => setShow(!show)}
                    aria-label={show ? 'Hide password' : 'Show password'}
                    className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded text-gray-500 hover:text-gray-800"
                  >
                    {show ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                  </button>
                </span>
              )}
            </Field>
          </div>
          {error && (
            <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" icon={LogIn} className="mt-6 w-full">
            Sign in
          </Button>
          <div className="mt-5 flex gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>
              Preview mode (no server yet). Sign in with <strong>pranav@krushisetu.in</strong> and password <strong>{DEMO_PASSWORD}</strong>. Real logins come with the Django
              backend.
            </p>
          </div>
        </form>
      </section>
    </main>
  )
}
