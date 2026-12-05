import { useEffect, useRef, useState } from 'react'
import { Link, NavLink } from 'react-router'
import logo from '../assets/logo.svg'
import { signOut, useAccount } from '../lib/account.js'

const navLinks = [
  { label: 'Home', href: '/', className: 'px-4 text-muted hover:bg-primary-soft/50 hover:text-primary' },
  { label: 'Explore', href: '/explore', className: 'px-4 text-muted hover:bg-primary-soft/50 hover:text-primary' },
  { label: 'Carbon Credits', href: '/carbon-credits', className: 'px-4 text-carbon hover:opacity-80 md:px-1' },
]

function NavLinks({ onNavigate }) {
  return navLinks.map(({ label, href, className }) => (
    <NavLink
      key={label}
      to={href}
      onClick={onNavigate}
      className={({ isActive }) =>
        `flex h-9 items-center rounded-2xl text-sm font-medium whitespace-nowrap transition duration-300 ${isActive ? 'bg-primary-soft px-4 text-primary' : className}`
      }
    >
      {label}
    </NavLink>
  ))
}
function AuthButtons() {
  const account = useAccount()
  const base =
    'flex h-9 min-w-[62px] flex-1 items-center justify-center rounded-2xl px-2 text-xs font-semibold whitespace-nowrap transition md:flex-none'

  if (account) {
    return (
      <>
        <span className="flex h-9 min-w-0 flex-1 items-center gap-2 text-xs font-semibold text-foreground md:flex-none">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-soft text-primary" aria-hidden="true">
            {account.name[0].toUpperCase()}
          </span>
          <span className="truncate md:max-w-32">Hi, {account.name.split(' ')[0]}</span>
        </span>
        <button type="button" onClick={signOut} className={`${base} border border-primary text-primary hover:bg-primary-soft`}>
          Log out
        </button>
      </>
    )
  }

  return (
    <>
      <Link to="/signup" className={`${base} border border-primary text-primary hover:bg-primary-soft`}>
        Sign up
      </Link>
      <Link to="/login" className={`${base} shine bg-primary text-white shadow-md shadow-primary/10 hover:bg-primary/90`}>
        Login
      </Link>
    </>
  )
}

function Header() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const progress = useRef(null)
  const closeMenu = () => setMenuOpen(false)

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 8)
      const max = document.documentElement.scrollHeight - window.innerHeight
      if (progress.current) progress.current.style.transform = `scaleX(${max > 0 ? window.scrollY / max : 0})`
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-[background-color,box-shadow,border-color] duration-300 ${scrolled ? 'border-transparent bg-background/80 shadow-lg shadow-black/5 backdrop-blur-lg' : 'border-line bg-background'}`}
    >
      <div
        ref={progress}
        className="absolute inset-x-0 -bottom-px h-0.5 origin-left scale-x-0 bg-linear-to-r from-primary via-lang to-carbon"
        aria-hidden="true"
      />
      <div className="mx-auto flex h-16 max-w-screen-2xl items-center px-4">
        <Link to="/" onClick={closeMenu} className="group flex items-center gap-2.5">
          <img src={logo} alt="" className="h-[29px] w-7 transition duration-700 group-hover:rotate-[360deg]" />
          <span className="text-lg font-bold">Krushisetu</span>
        </Link>

        <nav aria-label="Main" className="ml-6 hidden items-center gap-1 md:flex lg:ml-16 xl:ml-36">
          <NavLinks />
        </nav>

        <div className="ml-auto flex items-center gap-3">
          <button type="button" aria-label="Language: English" className="flex items-center gap-1 text-xs font-medium text-lang">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-4" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="M2 12h20M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
            </svg>
            EN
          </button>

          <div className="hidden items-center gap-1 md:flex">
            <AuthButtons />
          </div>

          <button
            type="button"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() => setMenuOpen((open) => !open)}
            className="-mr-2 p-2 md:hidden"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="size-6" aria-hidden="true">
              <path d={menuOpen ? 'M6 6l12 12M18 6L6 18' : 'M4 6h16M4 12h16M4 18h16'} />
            </svg>
          </button>
        </div>
      </div>

      {menuOpen && (
        <div id="mobile-menu" className="animate-[fade-up_0.25s_ease-out] border-t border-line px-4 py-4 md:hidden">
          <nav aria-label="Main" className="flex flex-col gap-1">
            <NavLinks onNavigate={closeMenu} />
          </nav>
          <div className="mt-4 flex gap-2" onClick={closeMenu}>
            <AuthButtons />
          </div>
        </div>
      )}
    </header>
  )
}

export default Header
