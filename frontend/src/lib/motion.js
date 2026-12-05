import { useEffect, useRef } from 'react'

// Pointer effects only make sense with a mouse, and never when motion is reduced.
function pointerEffectsAllowed() {
  return matchMedia('(hover: hover) and (pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches
}

// Tilts the element towards the pointer. Pair with the .tilt and .tilt-glare classes.
export function useTilt(maxDegrees = 6) {
  const ref = useRef(null)

  useEffect(() => {
    const element = ref.current
    if (!element || !pointerEffectsAllowed()) return
    let frame

    function move(event) {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const box = element.getBoundingClientRect()
        const x = (event.clientX - box.left) / box.width
        const y = (event.clientY - box.top) / box.height
        element.style.setProperty('--rx', `${(0.5 - y) * maxDegrees * 2}deg`)
        element.style.setProperty('--ry', `${(x - 0.5) * maxDegrees * 2}deg`)
        element.style.setProperty('--gx', `${x * 100}%`)
        element.style.setProperty('--gy', `${y * 100}%`)
        element.dataset.tilting = ''
      })
    }

    function leave() {
      cancelAnimationFrame(frame)
      element.style.setProperty('--rx', '0deg')
      element.style.setProperty('--ry', '0deg')
      delete element.dataset.tilting
    }

    element.addEventListener('pointermove', move)
    element.addEventListener('pointerleave', leave)
    return () => {
      cancelAnimationFrame(frame)
      element.removeEventListener('pointermove', move)
      element.removeEventListener('pointerleave', leave)
    }
  }, [maxDegrees])

  return ref
}
