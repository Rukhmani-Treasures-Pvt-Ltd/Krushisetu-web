import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Bell, CalendarDays, ChevronDown, Handshake, LogOut, Menu as MenuIcon, Plus, Search, ShoppingBasket, Sprout, Store,
  Tractor, WalletCards, X,
} from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import Logo from '../../components/Logo.jsx'
import { setCollection, useDb } from '../lib/db.js'
import { cropName } from '../lib/derive.js'
import { date, dateTime, initials } from '../lib/format.js'
import { adminLogOut, adminRoleLabel, useAdmin } from '../lib/session.js'
import { ConfirmHost, Menu, Toaster } from '../ui/Overlay.jsx'
import { nav } from './nav.js'

const matchesBase = (pathname, base) => [base].flat().some((b) => pathname === b || pathname.startsWith(`${b}/`))

function Brand() {
  return (
    <Link to="/admin" className="flex items-center gap-2.5 px-4 py-4" style={{ '--color-foreground': '#dcfce7', '--color-accent': '#facc15' }}>
      <Logo className="size-10 shrink-0" />
      <span>
        <span className="block font-heading text-xl leading-tight font-bold text-white">KrushiSetu</span>
        <span className="block text-[11px] leading-tight text-green-100/80">Connecting Farmers to Better Opportunities</span>
      </span>
    </Link>
  )
}

function Sidebar({ onNavigate, badges }) {
  const { pathname, search } = useLocation()
  const groupFor = (path) => nav.find((g) => g.base && matchesBase(path, g.base))?.label ?? null
  const [open, setOpen] = useState(() => groupFor(pathname))
  // Opening another module from a link expands its group.
  const [seenPath, setSeenPath] = useState(pathname)
  if (seenPath !== pathname) {
    setSeenPath(pathname)
    if (groupFor(pathname)) setOpen(groupFor(pathname))
  }
  const here = pathname + search

  const itemClass = (active) =>
    `flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition ${active ? 'bg-green-600 text-white shadow-sm' : 'text-green-50/90 hover:bg-white/10 hover:text-white'}`

  return (
    <nav aria-label="Admin" className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
      {nav.map((group) => {
        const Icon = group.icon
        const badge = group.badge && badges[group.badge]
        if (group.to) {
          return (
            <NavLink key={group.label} to={group.to} end onClick={onNavigate} className={({ isActive }) => itemClass(isActive)}>
              <Icon className="size-[18px] shrink-0" aria-hidden="true" />
              <span className="flex-1 truncate">{group.label}</span>
              {badge > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white">{badge}</span>}
            </NavLink>
          )
        }
        const expanded = open === group.label
        const active = matchesBase(pathname, group.base)
        const id = `nav-${group.label.replace(/\W+/g, '-')}`
        return (
          <div key={group.label}>
            <button type="button" aria-expanded={expanded} aria-controls={id} onClick={() => setOpen(expanded ? null : group.label)} className={itemClass(active && !expanded)}>
              <Icon className="size-[18px] shrink-0" aria-hidden="true" />
              <span className="flex-1 truncate text-left">{group.label}</span>
              <ChevronDown className={`size-4 shrink-0 transition ${expanded ? 'rotate-180' : '-rotate-90'}`} aria-hidden="true" />
            </button>
            {expanded && (
              <ul id={id} className="mt-0.5 mb-1 ml-5 space-y-0.5 border-l border-white/15 pl-3">
                {group.items.map(([label, to]) => {
                  // Exact match on path + query, falling back to the path for detail pages.
                  const [path, query = ''] = to.split('?')
                  const current = query ? here === to : here === path || (pathname === path && !search.includes('filters') && !search.includes('tab=expiring'))
                  return (
                    <li key={to}>
                      <Link
                        to={to}
                        onClick={onNavigate}
                        aria-current={current ? 'page' : undefined}
                        className={`block rounded-md px-2.5 py-1.5 text-[13px] transition ${current ? 'bg-white/15 font-semibold text-white' : 'text-green-100/80 hover:bg-white/10 hover:text-white'}`}
                      >
                        {label}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )
      })}
    </nav>
  )
}

function GlobalSearch() {
  const db = useDb()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  const q = query.trim().toLowerCase()
  const results = useMemo(() => {
    if (q.length < 2) return []
    const out = []
    for (const u of db.users) {
      if (`${u.name} ${u.phone} ${u.id} ${u.company ?? ''} ${u.district}`.toLowerCase().includes(q))
        out.push({ to: `/admin/${u.role}s/${u.id}`, title: u.company ? `${u.name} · ${u.company}` : u.name, meta: `${u.role === 'farmer' ? 'Farmer' : 'Buyer'} · ${u.id} · ${u.district}` })
      if (out.length >= 6) break
    }
    for (const l of db.listings) {
      if (out.length >= 10) break
      if (`${l.id} ${cropName(l.crop)} ${l.variety} ${l.district}`.toLowerCase().includes(q)) out.push({ to: `/admin/listings/${l.id}`, title: `${cropName(l.crop)} – ${l.variety}`, meta: `Listing · ${l.id} · ${l.district}` })
    }
    for (const t of db.transactions) {
      if (out.length >= 12) break
      if (t.id.toLowerCase().includes(q)) out.push({ to: `/admin/transactions/${t.id}`, title: t.id, meta: `Transaction · ₹${t.amount}` })
    }
    return out
  }, [db, q])

  useEffect(() => {
    const close = (e) => !box.current?.contains(e.target) && setOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  return (
    <div ref={box} className="relative hidden max-w-xl flex-1 md:block">
      <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
      <input
        type="search"
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls="admin-search-results"
        aria-label="Search farmers, buyers, crops, transactions"
        placeholder="Search farmers, buyers, crops, locations…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false)
          if (e.key === 'Enter' && results[0]) {
            navigate(results[0].to)
            setOpen(false)
            setQuery('')
          }
        }}
        className="h-10 w-full rounded-full border border-gray-200 bg-gray-100/80 pr-4 pl-10 text-sm focus:border-green-600 focus:bg-white focus:ring-2 focus:ring-green-600/20 focus:outline-none"
      />
      {open && q.length >= 2 && (
        <ul id="admin-search-results" role="listbox" className="absolute top-full right-0 left-0 z-40 mt-1 max-h-96 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 shadow-lg">
          {results.length === 0 && <li className="px-3 py-3 text-sm text-gray-500">No results for “{query}”</li>}
          {results.map((r) => (
            <li key={r.to} role="option" aria-selected="false">
              <Link
                to={r.to}
                onClick={() => {
                  setOpen(false)
                  setQuery('')
                }}
                className="block rounded-lg px-3 py-2 hover:bg-gray-100"
              >
                <span className="block text-sm font-semibold text-gray-900">{r.title}</span>
                <span className="block text-xs text-gray-500">{r.meta}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function NotificationsMenu({ notifications }) {
  const unread = notifications.filter((n) => !n.read).length
  const markAll = () => setCollection('notifications', (list) => list.map((n) => ({ ...n, read: true })))
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => (e.type === 'keydown' ? e.key === 'Escape' : !ref.current?.contains(e.target)) && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="relative grid size-10 place-items-center rounded-full text-gray-600 hover:bg-gray-100"
      >
        <Bell className="size-5" aria-hidden="true" />
        {unread > 0 && <span className="absolute top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{unread}</span>}
      </button>
      {open && (
        <div className="absolute top-full right-0 z-40 mt-1 w-80 rounded-xl border border-gray-200 bg-white shadow-lg">
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
            <p className="font-bold text-gray-900">Notifications</p>
            {unread > 0 && (
              <button type="button" onClick={markAll} className="text-xs font-semibold text-green-700 hover:underline">
                Mark all as read
              </button>
            )}
          </div>
          <ul className="max-h-80 overflow-y-auto p-1">
            {notifications.slice(0, 6).map((n) => (
              <li key={n.id}>
                <Link
                  to={n.link}
                  onClick={() => {
                    setOpen(false)
                    setCollection('notifications', (list) => list.map((x) => (x.id === n.id ? { ...x, read: true } : x)))
                  }}
                  className="flex gap-2 rounded-lg px-3 py-2 hover:bg-gray-50"
                >
                  <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read ? 'bg-transparent' : 'bg-green-600'}`} aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-gray-900">{n.title}</span>
                    <span className="block truncate text-xs text-gray-600">{n.text}</span>
                    <span className="block text-[11px] text-gray-400">{dateTime(n.at)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Link to="/admin/notifications" onClick={() => setOpen(false)} className="block border-t border-gray-100 px-4 py-2.5 text-center text-sm font-semibold text-green-700 hover:bg-gray-50">
            View all notifications
          </Link>
        </div>
      )}
    </div>
  )
}

export default function AdminLayout() {
  const admin = useAdmin()
  const db = useDb()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [drawer, setDrawer] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [now] = useState(() => Date.now())
  const [seenPath, setSeenPath] = useState(pathname)
  if (seenPath !== pathname) {
    setSeenPath(pathname)
    setDrawer(false)
  }
  const badges = {
    notifications: db.notifications.filter((n) => !n.read).length,
    tickets: db.tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length,
  }

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  const quickAdd = [
    { label: 'Add Farmer', icon: Tractor, to: '/admin/farmers/new' },
    { label: 'Add Buyer', icon: Store, to: '/admin/buyers/new' },
    { label: 'Add Crop Listing', icon: Sprout, to: '/admin/listings/new' },
    { label: 'Add Requirement', icon: ShoppingBasket, to: '/admin/requirements/new' },
    { label: 'Create Connection', icon: Handshake, to: '/admin/connections/new' },
    { label: 'Create Plan', icon: WalletCards, to: '/admin/plans/new' },
  ]

  return (
    <div className="min-h-svh bg-[#f4f7f4] font-body text-gray-900">
      <a href="#admin-main" className="sr-only z-50 rounded bg-white px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Skip to content
      </a>
      {drawer && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setDrawer(false)} aria-hidden="true" />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-gradient-to-b from-[#0b3d20] via-[#0e4a27] to-[#0b3d20] transition-transform ${drawer ? 'translate-x-0' : '-translate-x-full'} ${collapsed ? 'lg:-translate-x-full' : 'lg:translate-x-0'}`}
      >
        <div className="flex items-center justify-between">
          <Brand />
          <button type="button" onClick={() => setDrawer(false)} aria-label="Close menu" className="mr-3 grid size-9 place-items-center rounded-lg text-white/80 hover:bg-white/10 lg:hidden">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <Sidebar onNavigate={() => setDrawer(false)} badges={badges} />
        <p className="border-t border-white/10 px-5 py-3 text-xs leading-relaxed text-green-100/70">
          Empowering Farmers · Enabling Markets · Growing Together
        </p>
      </aside>

      <div className={`flex min-h-svh flex-col transition-[padding] ${collapsed ? '' : 'lg:pl-64'}`}>
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-gray-200 bg-white/95 px-4 backdrop-blur md:px-6">
          <button
            type="button"
            aria-label="Toggle menu"
            onClick={() => (window.matchMedia('(min-width: 1024px)').matches ? setCollapsed(!collapsed) : setDrawer(true))}
            className="grid size-10 place-items-center rounded-lg text-gray-700 hover:bg-gray-100"
          >
            <MenuIcon className="size-5" aria-hidden="true" />
          </button>
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden items-center gap-2 rounded-lg border border-gray-200 px-3 py-1.5 text-xs xl:flex">
              <CalendarDays className="size-4 text-gray-500" aria-hidden="true" />
              <span>
                <span className="block font-semibold text-gray-900">Today</span>
                <span className="block text-gray-500">{date(now)}</span>
              </span>
            </span>
            <Menu
              label="Quick add"
              triggerClass="rounded-lg"
              trigger={
                <span className="flex h-10 items-center gap-1.5 rounded-lg bg-green-700 px-3 text-sm font-semibold text-white hover:bg-green-800">
                  <Plus className="size-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Quick Add</span>
                </span>
              }
              items={quickAdd}
            />
            <NotificationsMenu notifications={db.notifications} />
            <Menu
              label="Account menu"
              triggerClass="rounded-full"
              trigger={
                <span className="flex items-center gap-2 rounded-full py-1 pr-1 pl-1 hover:bg-gray-100 md:pr-2">
                  <span className="grid size-9 place-items-center rounded-full bg-green-700 text-xs font-bold text-white">{initials(admin.name || admin.email)}</span>
                  <span className="hidden text-left md:block">
                    <span className="block text-sm leading-tight font-semibold text-gray-900">{admin.name || admin.email}</span>
                    <span className="block text-xs leading-tight text-gray-500">{adminRoleLabel(admin)}</span>
                  </span>
                  <ChevronDown className="hidden size-4 text-gray-500 md:block" aria-hidden="true" />
                </span>
              }
              items={[
                {
                  label: 'Log out',
                  icon: LogOut,
                  danger: true,
                  onClick: () => {
                    adminLogOut()
                    navigate('/admin/login')
                  },
                },
              ]}
            />
          </div>
        </header>
        <main id="admin-main" className="min-w-0 flex-1 px-4 py-6 md:px-6">
          <Outlet />
        </main>
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 bg-white px-6 py-3 text-xs text-gray-500">
          <p>© {new Date(now).getFullYear()} KrushiSetu Agri Solutions Pvt. Ltd. All rights reserved.</p>
          <nav aria-label="Footer" className="flex gap-4">
            <Link to="/terms" className="hover:text-green-700">
              Terms
            </Link>
            <Link to="/privacy" className="hover:text-green-700">
              Privacy
            </Link>
            <Link to="/admin/support" className="hover:text-green-700">
              Support
            </Link>
          </nav>
        </footer>
      </div>
      <ConfirmHost />
      <Toaster />
    </div>
  )
}
