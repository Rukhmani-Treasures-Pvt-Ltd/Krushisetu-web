import { useEffect, useRef, useState } from 'react'
import { ArrowUp } from 'lucide-react'
import { useT } from '../lib/i18n.js'

const RADIUS = 20
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

// Appears after some scrolling; its ring fills as you read down the page.
function BackToTop() {
  const t = useT()
  const [visible, setVisible] = useState(false)
  const ring = useRef(null)

  useEffect(() => {
    function onScroll() {
      const max = document.documentElement.scrollHeight - window.innerHeight
      const progress = max > 0 ? window.scrollY / max : 0
      setVisible(window.scrollY > 600)
      if (ring.current) ring.current.style.strokeDashoffset = `${CIRCUMFERENCE * (1 - progress)}`
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <button
      type="button"
      aria-label={t.backToTop}
      tabIndex={visible ? 0 : -1}
      aria-hidden={!visible}
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      className={`fixed right-5 bottom-5 z-40 grid size-12 place-items-center rounded-full bg-white/90 text-primary shadow-lg shadow-black/10 backdrop-blur transition duration-300 hover:-translate-y-1 hover:shadow-xl ${visible ? 'opacity-100' : 'pointer-events-none translate-y-4 opacity-0'}`}
    >
      <svg viewBox="0 0 48 48" className="absolute inset-0 size-12 -rotate-90" aria-hidden="true">
        <circle cx="24" cy="24" r={RADIUS} fill="none" strokeWidth="2.5" className="stroke-card-line" />
        <circle
          ref={ring}
          cx="24"
          cy="24"
          r={RADIUS}
          fill="none"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE}
          className="stroke-primary"
        />
      </svg>
      <ArrowUp className="size-5" aria-hidden="true" />
    </button>
  )
}

export default BackToTop
