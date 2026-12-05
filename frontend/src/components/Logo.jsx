// The Krushisetu mark, coloured by the current theme.
function Logo({ className }) {
  return (
    <svg viewBox="0 0 564 584" className={className} aria-hidden="true">
      <g className="fill-foreground">
        <path d="M98 0A184 190 0 0 1 282 190A184 190 0 0 1 98 0Z" />
        <path d="M466 0A184 190 0 0 0 282 190A184 190 0 0 0 466 0Z" />
        <path d="M0 102A184 190 0 0 1 184 292A184 190 0 0 1 0 102Z" />
        <path d="M564 102A184 190 0 0 0 380 292A184 190 0 0 0 564 102Z" />
        <path d="M0 482A184 190 0 0 0 184 292A184 190 0 0 0 0 482Z" />
        <path d="M564 482A184 190 0 0 1 380 292A184 190 0 0 1 564 482Z" />
      </g>
      <g className="fill-accent">
        <path d="M98 584A184 190 0 0 0 282 394A184 190 0 0 0 98 584Z" />
        <path d="M466 584A184 190 0 0 1 282 394A184 190 0 0 1 466 584Z" />
        <circle cx="282" cy="292" r="75" />
      </g>
    </svg>
  )
}

export default Logo
