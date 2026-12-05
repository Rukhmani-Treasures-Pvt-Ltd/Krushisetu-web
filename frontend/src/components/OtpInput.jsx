import { useEffect, useRef } from 'react'

const LENGTH = 6

// Six one-digit boxes. Typing moves forward, Backspace moves back, and a pasted or
// SMS-autofilled code fills every box.
function OtpInput({ value, onChange, disabled, label }) {
  const boxes = useRef([])

  // Disabled boxes drop focus while a code is checked; put the cursor back after a wrong code.
  useEffect(() => {
    if (!disabled && !value) boxes.current[0]?.focus()
  }, [disabled]) // eslint-disable-line react-hooks/exhaustive-deps

  function fillFrom(index, digits) {
    const next = (value.slice(0, index) + digits).slice(0, LENGTH)
    onChange(next)
    boxes.current[Math.min(next.length, LENGTH - 1)]?.focus()
  }

  return (
    <div role="group" aria-label={label} className="flex justify-between gap-2">
      {Array.from({ length: LENGTH }, (_, i) => (
        <input
          key={i}
          ref={(element) => (boxes.current[i] = element)}
          autoFocus={i === 0}
          type="text"
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`${label} digit ${i + 1}`}
          disabled={disabled}
          value={value[i] ?? ''}
          onFocus={(event) => event.target.select()}
          onChange={(event) => {
            const digits = event.target.value.replace(/\D/g, '')
            if (digits) fillFrom(Math.min(i, value.length), digits)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Backspace') {
              event.preventDefault()
              const at = value[i] ? i : i - 1
              if (at < 0) return
              onChange(value.slice(0, at))
              boxes.current[at]?.focus()
            } else if (event.key === 'ArrowLeft') boxes.current[i - 1]?.focus()
            else if (event.key === 'ArrowRight') boxes.current[i + 1]?.focus()
          }}
          className={`size-11 min-w-0 rounded-xl border-2 text-center text-lg font-semibold text-foreground outline-none transition duration-200 focus:border-primary focus:shadow-lg focus:shadow-primary/15 disabled:opacity-50 sm:size-12 ${value[i] ? 'animate-pop border-primary/60 bg-primary-soft/50' : 'border-[#e5e7e5] bg-white'}`}
        />
      ))}
    </div>
  )
}

export default OtpInput
