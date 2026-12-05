import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import Reveal from './Reveal.jsx'

function SectionHeading({ icon, title, linkLabel = 'See All', actions }) {
  return (
    <Reveal className="mb-6 flex items-center justify-between gap-4">
      <h2 className="flex items-center gap-2 text-xl font-bold tracking-tight text-foreground">
        {icon}
        {title}
      </h2>
      <div className="flex items-center gap-3">
        {actions}
        <Link
          to="/explore"
          aria-label={`${linkLabel}: ${title}`}
          className="group flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline"
        >
          {linkLabel}
          <ArrowRight className="size-4 transition duration-300 group-hover:translate-x-1" aria-hidden="true" />
        </Link>
      </div>
    </Reveal>
  )
}

export default SectionHeading
