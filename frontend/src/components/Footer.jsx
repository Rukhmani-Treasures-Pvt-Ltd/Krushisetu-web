import { Link } from 'react-router'

const columns = [
  {
    title: 'For Farmers',
    links: [
      { label: 'How to Sell', href: '/#how-it-works' },
      { label: 'Boost Listings', href: '/boost' },
      { label: 'Pricing', href: '/pricing' },
    ],
  },
  {
    title: 'For Buyers',
    links: [
      { label: 'How to Buy', href: '/#how-it-works' },
      { label: 'Subscription Plans', href: '/plans' },
      { label: 'Browse', href: '/explore' },
    ],
  },
  {
    title: 'Contact',
    links: [
      { label: 'support@krushisetu.com', href: 'mailto:support@krushisetu.com' },
      { label: '+91 888 888 8888', href: 'tel:+918888888888' },
    ],
  },
]

function Footer() {
  return (
    <footer className="bg-stone-950 px-4 py-12 font-body text-sm text-stone-400">
      <div className="mx-auto max-w-6xl">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="flex items-center gap-2 text-base font-bold text-white">
              <span className="grid size-8 place-items-center rounded-full bg-primary-dark" aria-hidden="true">
                K
              </span>
              KrushiSetu
            </p>
            <p className="mt-4">Farm to Market Direct</p>
          </div>

          {columns.map(({ title, links }) => (
            <div key={title}>
              <h2 className="font-heading text-base font-semibold tracking-tight text-white">{title}</h2>
              <ul className="mt-3 space-y-2">
                {links.map(({ label, href }) => (
                  <li key={label}>
                    <Link to={href} className="transition hover:text-white">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <p className="mt-8 border-t border-stone-800 pt-8 text-center">© 2026 KrushiSetu. All rights reserved.</p>
      </div>
    </footer>
  )
}

export default Footer
