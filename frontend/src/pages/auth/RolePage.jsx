import { useState } from 'react'
import { Check } from 'lucide-react'
import { useNavigate } from 'react-router'
import { useT } from '../../lib/i18n.js'
import AuthShell, { primaryButton } from './AuthShell.jsx'
import { roles } from './roles.js'

function RolePage() {
  const t = useT()
  const text = t.rolePage
  const [role, setRole] = useState('buyer')
  const navigate = useNavigate()

  return (
    <AuthShell theme={role} back="/login" step={1} width="max-w-lg">
      <h1 className="text-center text-3xl font-bold tracking-tight text-foreground">{text.title}</h1>
      <p className="mt-2 text-center text-lg text-muted">{text.text}</p>

      <fieldset className="mt-8 space-y-4">
        <legend className="sr-only">{text.legend}</legend>
        {Object.entries(roles).map(([id, { icon: Icon }]) => {
          const { description, perks } = text[id]
          const selected = role === id
          return (
            <label
              key={id}
              className={`relative flex cursor-pointer gap-5 rounded-[40px] border-2 p-6 transition duration-300 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/5 has-focus-visible:ring-2 has-focus-visible:ring-primary ${selected ? 'border-primary bg-primary-soft' : 'border-card-line bg-white/80 backdrop-blur hover:border-primary/40'}`}
            >
              <input type="radio" name="role" value={id} checked={selected} onChange={() => setRole(id)} className="sr-only" />
              <span
                className={`grid size-14 shrink-0 place-items-center rounded-full transition ${selected ? 'animate-pop bg-primary text-white shadow-lg shadow-primary/30' : 'bg-[#f3f5f3] text-muted'}`}
              >
                <Icon className="size-7" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-lg font-bold text-foreground">{t.roles[id]}</span>
                <span className="mt-1 block text-muted">{description}</span>
                <span className="mt-3 flex flex-wrap gap-2">
                  {perks.map((perk) => (
                    <span key={perk} className={`rounded-full px-2.5 py-1 text-sm text-muted ${selected ? 'bg-white' : 'bg-[#f3f5f3]'}`}>
                      {perk}
                    </span>
                  ))}
                </span>
              </span>
              {selected && (
                <span className="absolute top-6 right-6 grid size-6 animate-pop place-items-center rounded-full bg-primary text-white">
                  <Check className="size-4" aria-hidden="true" />
                </span>
              )}
            </label>
          )
        })}
      </fieldset>

      <button type="button" onClick={() => navigate(`/signup/${role}`)} className={`mt-10 ${primaryButton}`}>
        {text.continueAs(t.roles[role])}
      </button>
    </AuthShell>
  )
}

export default RolePage
