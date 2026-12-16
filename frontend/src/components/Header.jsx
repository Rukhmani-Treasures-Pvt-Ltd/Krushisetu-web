import { useEffect, useRef, useState } from 'react'
import { Bell, Check, ChevronDown, CreditCard, Globe, Heart, LifeBuoy, LogOut, MapPin, Package, Phone, ReceiptIndianRupee, Search, UserRound } from 'lucide-react'
import { Form, Link, NavLink, useLocation, useNavigate } from 'react-router'
import logo from '../assets/logo.svg'
import Avatar from './Avatar.jsx'
import { BellPanel } from './Notifications.jsx'
import SuggestInput from './SuggestInput.jsx'
import { signOut, useAccount } from '../lib/account.js'
import { useT } from '../lib/i18n.js'
import { chooseLanguageFirst, setLanguage, siteLanguages, useLanguage } from '../lib/language.js'
import { stateLabel } from '../lib/indianStates.js'
import { notifications } from '../lib/notifications.js'
import { formatPhone } from '../lib/phone.js'

function navLinksFor(account) {
  return [
    { key: 'home', href: '/' },
    // Farmers sell rather than browse, so they get Sell instead of Explore.
    account?.role === 'farmer' ? { key: 'sell', href: '/sell' } : { key: 'explore', href: '/explore' },
    account?.role === 'buyer' && { key: 'contacts', href: '/contacts', label: (t) => t.buyer.myContacts },
    account?.role === 'buyer' && { key: 'requirements', href: '/requirements', label: (t) => t.req.navBuyer },
    account?.role === 'farmer' && { key: 'requirements', href: '/requirements', label: (t) => t.req.navFarmer },
  ].filter(Boolean)
}

function NavLinks({ account, onNavigate }) {
  const t = useT()
  return navLinksFor(account).map(({ key, href, label }) => (
    <NavLink
      key={key}
      to={href}
      end={href === '/'}
      onClick={onNavigate}
      className={({ isActive }) =>
        `flex h-9 items-center gap-1.5 rounded-2xl px-4 text-sm font-medium whitespace-nowrap transition duration-300 ${
          isActive ? 'bg-primary-soft text-primary' : 'text-muted hover:bg-primary-soft/50 hover:text-primary'
        }`
      }
    >
      {label ? label(t) : t.nav[key]}
    </NavLink>
  ))
}

// Open/close state for a small dropdown; closes on outside click or Escape.
function usePopover() {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const onPointer = (event) => ref.current?.contains(event.target) || setOpen(false)
    const onKey = (event) => event.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return { open, setOpen, ref }
}

const panel = 'absolute top-12 right-0 z-50 animate-[fade-up_0.2s_ease-out] rounded-3xl border border-card-line bg-white shadow-xl shadow-black/10'
const roundButton = 'grid size-10 place-items-center rounded-full transition'
// On a phone the bell's list spans the screen; from sm it hangs under the bell.
const bellPanel = 'fixed inset-x-3 top-16 z-50 animate-[fade-up_0.2s_ease-out] rounded-3xl border border-card-line bg-white shadow-xl shadow-black/10 sm:absolute sm:inset-x-auto sm:top-12 sm:right-0'

function LanguagePicker() {
  const t = useT()
  const language = useLanguage()
  const popover = usePopover()
  const current = siteLanguages.find(({ id }) => id === language) ?? siteLanguages[0]

  useEffect(() => {
    document.documentElement.lang = current.id
  }, [current.id])

  return (
    <div ref={popover.ref} className="relative">
      <button
        type="button"
        aria-label={t.header.changeLanguage(current.label)}
        aria-expanded={popover.open}
        onClick={() => popover.setOpen(!popover.open)}
        className="flex h-10 items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold text-lang transition hover:bg-lang/10"
      >
        <Globe className="size-4" aria-hidden="true" />
        {current.short}
        <ChevronDown className={`hidden size-3.5 transition sm:block ${popover.open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {popover.open && (
        <div className={`${panel} w-52 p-2`}>
          <p className="px-3 pt-1.5 pb-2 text-xs font-semibold tracking-wide text-muted uppercase">{t.header.language}</p>
          {siteLanguages.map(({ id, label }) => {
            const selected = id === current.id
            return (
              <button
                key={id}
                type="button"
                lang={id}
                aria-pressed={selected}
                onClick={() => {
                  setLanguage(id)
                  popover.setOpen(false)
                }}
                className={`flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-sm font-medium transition ${selected ? 'bg-primary-soft text-primary' : 'text-foreground hover:bg-primary-soft/50'}`}
              >
                {label}
                {selected && <Check className="size-4" aria-hidden="true" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function AccountControls({ account }) {
  const t = useT()
  const bell = usePopover()
  const menu = usePopover()
  const unread = notifications.useUnreadCount()
  const state = stateLabel(t, account.state)
  const place = account.district || state
  const menuItem = 'flex w-full items-center gap-2.5 rounded-2xl px-3 py-2.5 text-sm font-medium transition'

  return (
    <>
      {place && (
        <span className="hidden max-w-40 items-center gap-1.5 text-sm text-foreground xl:flex" title={[account.district, state].filter(Boolean).join(', ')}>
          <MapPin className="size-4 shrink-0 text-muted" aria-hidden="true" />
          <span className="truncate">{place}</span>
        </span>
      )}

      {account.role === 'buyer' && (
        <Link to="/plans" className="hidden h-10 items-center rounded-full px-2 text-sm font-semibold text-amber-600 transition hover:bg-amber-50 xl:flex">
          {t.buyer.plans}
        </Link>
      )}

      <LanguagePicker />

      <div ref={bell.ref} className="relative">
        <button
          type="button"
          aria-label={t.notes.bellLabel(unread)}
          aria-expanded={bell.open}
          onClick={() => bell.setOpen(!bell.open)}
          className={`${roundButton} relative text-foreground hover:bg-primary-soft/60`}
        >
          <Bell className="size-5" aria-hidden="true" />
          {unread > 0 && (
            <span className="absolute top-0.5 right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-500 px-1 text-[10px] leading-none font-bold text-white ring-2 ring-background" aria-hidden="true">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>
        {bell.open && (
          <div className={bellPanel}>
            <BellPanel onClose={() => bell.setOpen(false)} />
          </div>
        )}
      </div>

      <div ref={menu.ref} className="relative">
        <button
          type="button"
          aria-label={t.header.accountMenu}
          aria-expanded={menu.open}
          onClick={() => menu.setOpen(!menu.open)}
          className={`${roundButton} hover:ring-2 hover:ring-primary/30`}
        >
          <Avatar account={account} className="size-10 text-sm" />
        </button>
        {menu.open && (
          <div className={`${panel} w-64 p-2`}>
            <div className="flex items-center gap-3 border-b border-card-line px-3 pt-2 pb-3">
              <Avatar account={account} className="size-11 text-base" />
              <div className="min-w-0">
                <p className="truncate font-semibold text-foreground">{account.name}</p>
                <p className="text-xs text-muted">+91 {formatPhone(account.phone)}</p>
                <p className="mt-1 inline-block rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary">{t.roles[account.role]}</p>
              </div>
            </div>
            <div className="pt-1">
              <Link to="/profile" onClick={() => menu.setOpen(false)} className={`${menuItem} text-foreground hover:bg-primary-soft/50`}>
                <UserRound className="size-4" aria-hidden="true" />
                {t.header.myProfile}
              </Link>
              {account.role === 'farmer' && (
                <Link to="/my-listings" onClick={() => menu.setOpen(false)} className={`${menuItem} text-foreground hover:bg-primary-soft/50`}>
                  <Package className="size-4" aria-hidden="true" />
                  {t.common.myListings}
                </Link>
              )}
              {account.role === 'buyer' && (
                <>
                  <Link to="/contacts" onClick={() => menu.setOpen(false)} className={`${menuItem} text-foreground hover:bg-primary-soft/50`}>
                    <Phone className="size-4" aria-hidden="true" />
                    {t.buyer.myContacts}
                  </Link>
                  <Link to="/profile" onClick={() => menu.setOpen(false)} className={`${menuItem} text-foreground hover:bg-primary-soft/50`}>
                    <Heart className="size-4" aria-hidden="true" />
                    {t.buyer.profile.saved}
                  </Link>
                  <Link to="/plans" onClick={() => menu.setOpen(false)} className={`${menuItem} text-amber-700 hover:bg-amber-50`}>
                    <CreditCard className="size-4" aria-hidden="true" />
                    {t.buyer.plansPage.title}
                  </Link>
                </>
              )}
              {(account.role === 'farmer' || account.role === 'buyer') && (
                <Link to="/payments" onClick={() => menu.setOpen(false)} className={`${menuItem} text-foreground hover:bg-primary-soft/50`}>
                  <ReceiptIndianRupee className="size-4" aria-hidden="true" />
                  {t.pay.title}
                </Link>
              )}
              <Link to="/help" onClick={() => menu.setOpen(false)} className={`${menuItem} text-foreground hover:bg-primary-soft/50`}>
                <LifeBuoy className="size-4" aria-hidden="true" />
                {t.support.title}
              </Link>
              <button
                type="button"
                onClick={() => {
                  menu.setOpen(false)
                  signOut()
                }}
                className={`${menuItem} text-red-600 hover:bg-red-50`}
              >
                <LogOut className="size-4" aria-hidden="true" />
                {t.header.logOut}
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  )
}

function GuestButtons() {
  const t = useT()
  const base = 'flex h-9 min-w-[62px] flex-1 items-center justify-center rounded-2xl px-2 text-xs font-semibold whitespace-nowrap transition md:flex-none'
  return (
    <>
      <Link to={chooseLanguageFirst('/signup')} className={`${base} border border-primary text-primary hover:bg-primary-soft`}>
        {t.header.signUp}
      </Link>
      <Link to={chooseLanguageFirst('/login')} className={`${base} shine bg-primary text-white shadow-md shadow-primary/10 hover:bg-primary/90`}>
        {t.header.login}
      </Link>
    </>
  )
}

function Header() {
  const t = useT()
  const account = useAccount()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const progress = useRef(null)
  const closeMenu = () => setMenuOpen(false)
  const showSearch = Boolean(account) && account.role !== 'farmer' && !pathname.startsWith('/explore')

  // Algorithm 7: picking a suggestion searches for it on Explore (a category opens that category).
  function pickSuggestion(suggestion) {
    const params = new URLSearchParams()
    if (suggestion.query) params.set('q', suggestion.query)
    if (suggestion.category) params.set('category', suggestion.category)
    navigate(`/explore?${params}`)
  }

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
        className="absolute inset-x-0 -bottom-px h-0.5 origin-left scale-x-0 bg-linear-to-r from-primary via-lang to-sea"
        aria-hidden="true"
      />
      <div className="mx-auto flex h-16 max-w-screen-2xl items-center gap-3 px-4">
        <Link to="/" onClick={closeMenu} className="group flex shrink-0 items-center gap-2.5">
          <img src={logo} alt="" className="h-[29px] w-7 transition duration-700 group-hover:rotate-[360deg]" />
          <span className="text-lg font-bold">Krushisetu</span>
        </Link>

        <nav aria-label={t.mainNav} className={`hidden items-center gap-1 md:flex ${account ? 'ml-4 lg:ml-8' : 'ml-6 lg:ml-16 xl:ml-36'}`}>
          <NavLinks account={account} />
        </nav>

        {showSearch && (
          <Form
            role="search"
            action="/explore"
            className="relative mx-auto hidden h-11 w-full max-w-md items-center gap-2.5 rounded-full bg-[#f3f5f3] px-4 ring-primary/30 transition focus-within:bg-white focus-within:ring-2 lg:flex"
          >
            <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
            <SuggestInput
              onPick={pickSuggestion}
              type="search"
              name="q"
              aria-label={t.header.searchLabel}
              placeholder={t.header.search}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
            />
          </Form>
        )}

        <div className={`flex shrink-0 items-center gap-2 ${showSearch ? 'ml-auto lg:ml-0' : 'ml-auto'}`}>
          {account ? (
            <AccountControls account={account} />
          ) : (
            <>
              <LanguagePicker />
              <div className="hidden items-center gap-1 md:flex">
                <GuestButtons />
              </div>
            </>
          )}

          <button
            type="button"
            aria-label={menuOpen ? t.header.closeMenu : t.header.openMenu}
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
          <nav aria-label={t.mainNav} className="flex flex-col gap-1">
            <NavLinks account={account} onNavigate={closeMenu} />
          </nav>
          {!account && (
            <div className="mt-4 flex gap-2" onClick={closeMenu}>
              <GuestButtons />
            </div>
          )}
        </div>
      )}
    </header>
  )
}

export default Header
