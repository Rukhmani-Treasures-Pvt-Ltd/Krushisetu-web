import { useRef } from 'react'
import { fmt } from '../lib/format.js'

// tabs: [{ id, label, count? }]. "underline" for page sections, "pill" for filters.
export function Tabs({ tabs, value, onChange, variant = 'underline', label = 'Sections', className = '' }) {
  const refs = useRef({})
  function onKeyDown(event, index) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const next = tabs[(index + step + tabs.length) % tabs.length]
    onChange(next.id)
    refs.current[next.id]?.focus()
  }
  const pill = variant === 'pill'
  return (
    <div
      role="tablist"
      aria-label={label}
      className={`flex max-w-full gap-1 overflow-x-auto ${pill ? 'flex-wrap' : 'border-b border-gray-200'} ${className}`}
    >
      {tabs.map((tab, index) => {
        const selected = tab.id === value
        return (
          <button
            key={tab.id}
            ref={(node) => (refs.current[tab.id] = node)}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={
              pill
                ? `h-9 rounded-lg border px-3.5 text-sm font-semibold whitespace-nowrap transition ${selected ? 'border-green-700 bg-green-700 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-green-600 hover:text-green-800'}`
                : `-mb-px border-b-2 px-3 py-2.5 text-sm font-semibold whitespace-nowrap transition ${selected ? 'border-green-700 text-green-800' : 'border-transparent text-gray-500 hover:text-gray-800'}`
            }
          >
            {tab.label}
            {tab.count != null && <span className={`ml-1.5 text-xs ${selected && pill ? 'text-white/80' : 'text-gray-400'}`}>({fmt(tab.count)})</span>}
          </button>
        )
      })}
    </div>
  )
}
