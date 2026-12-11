import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useT } from '../lib/i18n.js'
import { useLanguage } from '../lib/language.js'
import { placeLabel, placePath, samePlace, usePlaceList } from '../lib/places.js'

const OTHER = '__other__'

// A district, taluka or village drop-down whose choices follow the level above it:
//   <PlaceSelect id="district" level="district" place={form} onChange={(value) => ...} className={field} />
// With no list for that place (or "Not in the list?"), it becomes a text box so any name can be typed.
// `chevron`: draw our own arrow (for selects styled with appearance-none).
export default function PlaceSelect({ id, level, place, onChange, className = '', required = false, chevron = false, describedBy }) {
  const text = useT().places
  const language = useLanguage()
  const path = placePath(level, place)
  const list = usePlaceList(path)
  const [typingFor, setTypingFor] = useState(null) // the path for which the person chose "type it"
  const value = place[level] ?? ''
  const noList = list.status === 'error' || (list.status === 'ready' && list.items.length === 0)

  if (noList || (path && typingFor === path)) {
    return (
      <div>
        <input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          required={required}
          maxLength={60}
          disabled={!path}
          autoFocus={typingFor === path && !noList}
          placeholder={path ? text.type[level] : text.locked[level]}
          aria-describedby={describedBy}
          className={className}
        />
        {!noList && (
          <button
            type="button"
            onClick={() => {
              setTypingFor(null)
              onChange('')
            }}
            className="mt-1.5 px-2 text-xs font-semibold text-primary hover:underline"
          >
            {text.backToList}
          </button>
        )}
      </div>
    )
  }

  const match = list.items.find((item) => samePlace(item.name, value))
  const selected = match ? match.name : value
  const placeholder = !path ? text.locked[level] : list.status === 'loading' ? text.loading : text.choose[level]

  const select = (
    <select
      id={id}
      value={selected}
      required={required}
      disabled={list.status !== 'ready'}
      aria-describedby={describedBy}
      aria-busy={list.status === 'loading'}
      onChange={(event) => {
        if (event.target.value === OTHER) {
          setTypingFor(path)
          onChange('')
        } else onChange(event.target.value)
      }}
      className={`${className} cursor-pointer disabled:cursor-not-allowed ${chevron ? 'appearance-none pr-12' : ''} ${selected ? '' : 'text-muted'}`}
    >
      <option value="">{placeholder}</option>
      {value && !match && list.status === 'ready' && <option value={value}>{value}</option>}
      {list.items.map((item) => (
        <option key={item.name} value={item.name} className="text-foreground">
          {placeLabel(language, item)}
        </option>
      ))}
      {list.status === 'ready' && (
        <option value={OTHER} className="text-foreground">
          {text.other}
        </option>
      )}
    </select>
  )
  if (!chevron) return select
  return (
    <div className="relative">
      {select}
      <ChevronDown className="pointer-events-none absolute top-1/2 right-5 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
    </div>
  )
}
