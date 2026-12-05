import { useEffect, useRef } from 'react'

let observer

function getObserver() {
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.dataset.visible = ''
        observer.unobserve(entry.target)
      }
    },
    { rootMargin: '0px 0px -40px 0px' },
  )
  return observer
}

// Fades its content up into place the first time it scrolls into view.
function Reveal({ as: Tag = 'div', delay = 0, className = '', style, children, ...rest }) {
  const ref = useRef(null)

  useEffect(() => {
    const element = ref.current
    getObserver().observe(element)
    return () => getObserver().unobserve(element)
  }, [])

  return (
    <Tag ref={ref} className={`reveal ${className}`} style={{ '--delay': `${delay}ms`, ...style }} {...rest}>
      {children}
    </Tag>
  )
}

export default Reveal
