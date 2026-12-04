import { ArrowRight } from 'lucide-react'

function SectionHeading({ icon, title, linkLabel = 'See All' }) {
  return (
    <div className="mb-6 flex items-center justify-between gap-4">
      <h2 className="flex items-center gap-2 text-xl font-bold tracking-tight text-foreground">
        {icon}
        {title}
      </h2>
      <a
        href="#explore"
        aria-label={`${linkLabel}: ${title}`}
        className="flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline"
      >
        {linkLabel}
        <ArrowRight className="size-4" aria-hidden="true" />
      </a>
    </div>
  )
}

export default SectionHeading
