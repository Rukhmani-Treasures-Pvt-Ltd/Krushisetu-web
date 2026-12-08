import { useId } from 'react'
import { ChevronDown, Search } from 'lucide-react'
import { inputClass } from './styles.js'

// A labelled form control. The child gets the id, so the label is linked to it.
export function Field({ label, required, hint, error, children, className = '' }) {
  const id = useId()
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-gray-700">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </label>
      {typeof children === 'function' ? children({ id, invalid: Boolean(error) }) : children}
      {error ? (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>
      )}
    </div>
  )
}

export function Input({ className = '', invalid, ...props }) {
  return <input aria-invalid={invalid || undefined} className={`${inputClass} ${invalid ? 'border-red-400' : ''} ${className}`} {...props} />
}

export function Textarea({ className = '', rows = 4, invalid, ...props }) {
  return <textarea rows={rows} aria-invalid={invalid || undefined} className={`${inputClass} h-auto py-2 ${invalid ? 'border-red-400' : ''} ${className}`} {...props} />
}

// options: ['a', 'b'] or [['value', 'Label'], …]
export function Select({ options, placeholder, className = '', invalid, ...props }) {
  return (
    <span className={`relative block ${className}`}>
      <select aria-invalid={invalid || undefined} className={`${inputClass} appearance-none pr-8 ${invalid ? 'border-red-400' : ''}`} {...props}>
        {placeholder != null && <option value="">{placeholder}</option>}
        {options.map((option) => {
          const [value, label] = Array.isArray(option) ? option : [option, option]
          return (
            <option key={value} value={value}>
              {label}
            </option>
          )
        })}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-gray-500" aria-hidden="true" />
    </span>
  )
}

export function SearchInput({ className = '', label = 'Search', ...props }) {
  return (
    <span className={`relative block ${className}`}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
      <input type="search" aria-label={label} className={`${inputClass} pl-9`} {...props} />
    </span>
  )
}

export function Toggle({ checked, onChange, label, description, disabled }) {
  return (
    <label className={`relative flex items-center justify-between gap-4 ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
      {(label || description) && (
        <span className="min-w-0">
          {label && <span className="block text-sm font-semibold text-gray-900">{label}</span>}
          {description && <span className="block text-xs text-gray-500">{description}</span>}
        </span>
      )}
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span
        aria-hidden="true"
        className="relative h-6 w-11 shrink-0 rounded-full bg-gray-300 transition peer-checked:bg-green-600 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-green-700 after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5"
      />
    </label>
  )
}

export function Checkbox({ label, className = '', ...props }) {
  return (
    <label className={`inline-flex cursor-pointer items-center gap-2 text-sm text-gray-700 ${className}`}>
      <input type="checkbox" className="size-4 rounded border-gray-300 accent-green-700" {...props} />
      {label}
    </label>
  )
}

export function FormSection({ title, children, columns = 'sm:grid-cols-2 lg:grid-cols-3' }) {
  return (
    <fieldset className="min-w-0">
      {title && <legend className="mb-3 text-sm font-bold text-gray-900">{title}</legend>}
      <div className={`grid gap-4 ${columns}`}>{children}</div>
    </fieldset>
  )
}
