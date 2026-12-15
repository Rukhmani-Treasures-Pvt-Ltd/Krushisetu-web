import { useId, useState } from 'react'
import { LayoutGrid, MapPin, Search, Sprout } from 'lucide-react'
import { useT } from '../lib/i18n.js'
import { useSuggestions } from '../lib/suggest.js'

const icons = { crop: Sprout, category: LayoutGrid, place: MapPin, word: Search }
const capital = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text)

// What was typed, in bold where the suggestion starts with it ("Kan" + "da").
function Highlight({ label, typed }) {
  const lower = label.toLowerCase()
  const whole = typed.trim().toLowerCase()
  const last = whole.split(/\s+/).at(-1) ?? ''
  const end = whole && lower.startsWith(whole) ? whole.length : last && lower.startsWith(last) ? last.length : 0
  return (
    <>
      <strong className="font-semibold">{label.slice(0, end)}</strong>
      {label.slice(end)}
    </>
  )
}

// A search box with suggestions under it (Algorithm 7): crops in any language, categories, places.
// The parent form must be `relative`: the list opens under the whole form. `onPick(suggestion)` decides
// what a suggestion does; Enter with no suggestion chosen submits the form as before.
function SuggestInput({ inputRef, onPick, onChange, onKeyDown, ...props }) {
  const t = useT()
  const text = t.suggest
  const listId = useId()
  const [typed, setTyped] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const suggestions = useSuggestions(open ? typed : '')
  const shown = open && suggestions.length > 0
  const current = shown && active < suggestions.length ? active : -1

  function pick(suggestion) {
    setOpen(false)
    setActive(-1)
    onPick(suggestion)
  }

  function label(s) {
    if (s.kind === 'category') return t.exploreCategories[s.key] ?? capital(s.text)
    return capital(s.query)
  }

  function hint(s) {
    const parts = []
    if (s.kind === 'crop') {
      const name = t.interests.crops[s.key] ?? capital(s.key)
      if (name.toLowerCase() !== s.text.toLowerCase()) parts.push(name)
    } else if (s.kind === 'category') parts.push(text.category)
    else if (s.kind === 'place') parts.push(text.place)
    parts.push(s.count > 0 ? text.listings(s.count) : text.none)
    return parts.join(' · ')
  }

  function handleKeyDown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!shown) {
        setOpen(true)
        return
      }
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      // -1 is the box itself: Down from the last suggestion goes back to what was typed.
      setActive((index) => {
        const next = (index < suggestions.length ? index : -1) + step
        return next < -1 ? suggestions.length - 1 : next >= suggestions.length ? -1 : next
      })
    } else if (event.key === 'Enter' && current >= 0) {
      event.preventDefault()
      pick(suggestions[current])
    } else if (event.key === 'Escape' && shown) {
      event.preventDefault()
      setOpen(false)
      setActive(-1)
    }
    onKeyDown?.(event)
  }

  return (
    <>
      <input
        {...props}
        ref={inputRef}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={listId}
        aria-activedescendant={current >= 0 ? `${listId}-${current}` : undefined}
        autoComplete="off"
        onChange={(event) => {
          setTyped(event.target.value)
          setOpen(true)
          setActive(-1)
          onChange?.(event)
        }}
        onFocus={(event) => {
          setTyped(event.target.value)
          setOpen(true)
        }}
        onBlur={() => {
          setOpen(false)
          setActive(-1)
        }}
        onKeyDown={handleKeyDown}
      />
      <ul
        id={listId}
        role="listbox"
        aria-label={text.label}
        hidden={!shown}
        className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-2xl bg-white py-1.5 text-left shadow-xl ring-1 ring-card-line"
      >
        {shown &&
          suggestions.map((s, i) => {
            const Icon = icons[s.kind] ?? Search
            return (
              <li
                key={`${s.kind}:${s.key}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === current}
                // mousedown, not click: the box must not lose focus (and close the list) first.
                onMouseDown={(event) => {
                  event.preventDefault()
                  pick(s)
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-3 px-4 py-2.5 ${i === current ? 'bg-primary-soft' : ''}`}
              >
                <Icon className="size-4 shrink-0 text-muted" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                  <Highlight label={label(s)} typed={typed} />
                </span>
                <span className="shrink-0 text-xs text-muted">{hint(s)}</span>
              </li>
            )
          })}
      </ul>
    </>
  )
}

export default SuggestInput
