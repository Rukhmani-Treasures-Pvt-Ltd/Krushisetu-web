import { Link } from 'react-router'
import { useT } from '../lib/i18n.js'

// Labels are keys into t.footer, except the contact details, which are shown as they are.
const columns = [
  {
    title: 'forFarmers',
    links: [
      { label: 'howToSell', href: '/#how-it-works' },
      { label: 'boostListings', href: '/boost' },
      { label: 'pricing', href: '/pricing' },
    ],
  },
  {
    title: 'forBuyers',
    links: [
      { label: 'howToBuy', href: '/#how-it-works' },
      { label: 'plans', href: '/plans' },
      { label: 'browse', href: '/explore' },
    ],
  },
  {
    title: 'contact',
    links: [
      { label: 'faq', href: '/faq' },
      { label: 'blog', href: '/blog' },
      { text: 'support@krushisetu.com', href: 'mailto:support@krushisetu.com' },
      { text: '+91 888 888 8888', href: 'tel:+918888888888' },
    ],
  },
]

function Footer() {
  const { footer } = useT()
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
            <p className="mt-4">{footer.tagline}</p>
          </div>

          {columns.map(({ title, links }) => (
            <div key={title}>
              <h2 className="font-heading text-base font-semibold tracking-tight text-white">{footer[title]}</h2>
              <ul className="mt-3 space-y-2">
                {links.map(({ label, text, href }) => (
                  <li key={href + (label ?? text)}>
                    <Link to={href} className="transition hover:text-white">
                      {text ?? footer[label]}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <p className="mt-8 border-t border-stone-800 pt-8 text-center">{footer.rights}</p>
      </div>
    </footer>
  )
}

export default Footer
