import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import BackToTop from './components/BackToTop.jsx'
import Header from './components/Header.jsx'
import { ListingDialogHost } from './components/ListingDialog.jsx'
import { TestCheckoutHost } from './components/TestCheckout.jsx'
import { useAccount } from './lib/account.js'
import { chooseLanguageFirst } from './lib/language.js'
import ExplorePage from './pages/ExplorePage.jsx'
import LandingPage from './pages/LandingPage.jsx'

// Pages are downloaded when they are first opened, so the first visit loads only what it shows.
// After a new version is put live, an old page file can be gone: the site then reloads once.
const RELOADED = 'krushisetu.reloaded'
const lazyPage = (load) =>
  lazy(() =>
    load().then(
      (page) => {
        sessionStorage.removeItem(RELOADED)
        return page
      },
      (error) => {
        if (sessionStorage.getItem(RELOADED)) throw error
        sessionStorage.setItem(RELOADED, '1')
        window.location.reload()
        return new Promise(() => {})
      },
    ),
  )

const ComingSoonPage = lazyPage(() => import('./pages/ComingSoonPage.jsx'))
const PolicyPage = lazyPage(() => import('./pages/PolicyPage.jsx'))
const NotificationsPage = lazyPage(() => import('./pages/NotificationsPage.jsx'))
const PaymentsPage = lazyPage(() => import('./pages/PaymentsPage.jsx'))
const ArticlePage = lazyPage(() => import('./pages/content/ArticlePage.jsx'))
const BlogPage = lazyPage(() => import('./pages/content/BlogPage.jsx'))
const FaqPage = lazyPage(() => import('./pages/content/FaqPage.jsx'))
const AskPage = lazyPage(() => import('./pages/help/AskPage.jsx'))
const HelpPage = lazyPage(() => import('./pages/help/HelpPage.jsx'))
const TicketPage = lazyPage(() => import('./pages/help/TicketPage.jsx'))
const ProfilePage = lazyPage(() => import('./pages/ProfilePage.jsx'))
const LanguagePage = lazyPage(() => import('./pages/auth/LanguagePage.jsx'))
const LoginPage = lazyPage(() => import('./pages/auth/LoginPage.jsx'))
const GoogleLinkPage = lazyPage(() => import('./pages/auth/GoogleLinkPage.jsx'))
const LoginPhonePage = lazyPage(() => import('./pages/auth/LoginPhonePage.jsx'))
const RolePage = lazyPage(() => import('./pages/auth/RolePage.jsx'))
const SignupDonePage = lazyPage(() => import('./pages/auth/SignupDonePage.jsx'))
const SignupFormPage = lazyPage(() => import('./pages/auth/SignupFormPage.jsx'))
const BuyerHomePage = lazyPage(() => import('./pages/buyer/BuyerHomePage.jsx'))
const BuyerRequirementPage = lazyPage(() => import('./pages/buyer/BuyerRequirementPage.jsx'))
const ContactsPage = lazyPage(() => import('./pages/buyer/ContactsPage.jsx'))
const MyRequirementsPage = lazyPage(() => import('./pages/buyer/MyRequirementsPage.jsx'))
const PlansPage = lazyPage(() => import('./pages/buyer/PlansPage.jsx'))
const RequirementFormPage = lazyPage(() => import('./pages/buyer/RequirementFormPage.jsx'))
const BoostPage = lazyPage(() => import('./pages/farmer/BoostPage.jsx'))
const DashboardPage = lazyPage(() => import('./pages/farmer/DashboardPage.jsx'))
const FarmerRequirementPage = lazyPage(() => import('./pages/farmer/FarmerRequirementPage.jsx'))
const MyListingsPage = lazyPage(() => import('./pages/farmer/MyListingsPage.jsx'))
const PublishedPage = lazyPage(() => import('./pages/farmer/PublishedPage.jsx'))
const RequirementsBoardPage = lazyPage(() => import('./pages/farmer/RequirementsBoardPage.jsx'))
const SellPage = lazyPage(() => import('./pages/farmer/SellPage.jsx'))

// Each page fades in when the path changes.
function Page() {
  const { pathname } = useLocation()
  return (
    <div key={pathname} className="animate-page">
      <Suspense fallback={<div className="min-h-[60vh]" aria-busy="true" />}>
        <Outlet />
      </Suspense>
    </div>
  )
}

function Layout() {
  return (
    <>
      <Header />
      <Page />
      <ListingDialogHost />
      <TestCheckoutHost />
      <BackToTop />
      <ScrollRestoration />
    </>
  )
}

// "/" is the farmer's dashboard, the buyer's home, or the landing page for everyone signed out.
function HomePage() {
  const account = useAccount()
  if (account?.role === 'farmer') return <DashboardPage account={account} />
  if (account?.role === 'buyer') return <BuyerHomePage account={account} />
  return <LandingPage />
}

// Pages only a signed-in farmer can open.
function FarmerOnly({ page: Page }) {
  const account = useAccount()
  if (!account) return <Navigate to={chooseLanguageFirst('/login')} replace />
  if (account.role !== 'farmer') return <Navigate to="/" replace />
  return <Page account={account} />
}

// Pages only a signed-in buyer can open.
function BuyerOnly({ page: Page }) {
  const account = useAccount()
  if (!account) return <Navigate to={chooseLanguageFirst('/login')} replace />
  if (account.role !== 'buyer') return <Navigate to="/" replace />
  return <Page account={account} />
}

// Pages for any signed-in account.
function SignedInOnly({ page: Page }) {
  const account = useAccount()
  if (!account) return <Navigate to={chooseLanguageFirst('/login')} replace />
  return <Page account={account} />
}

// One address, a buyer page and a farmer page (buyer requirements).
function ByRole({ buyer: Buyer, farmer: Farmer }) {
  const account = useAccount()
  if (!account) return <Navigate to={chooseLanguageFirst('/login')} replace />
  if (account.role === 'buyer') return <Buyer account={account} />
  if (account.role === 'farmer') return <Farmer account={account} />
  return <Navigate to="/" replace />
}

// Explore is for buyers and visitors; farmers are sent to their dashboard.
function ExploreRoute() {
  const account = useAccount()
  return account?.role === 'farmer' ? <Navigate to="/" replace /> : <ExplorePage />
}

// Sign-up screens are full-page, without the site header.
function BareLayout() {
  return (
    <>
      <Page />
      <ScrollRestoration />
    </>
  )
}

const router = createBrowserRouter([
  // The admin panel is loaded only when someone opens /admin.
  { path: '/admin/*', lazy: async () => ({ Component: (await import('./admin/AdminApp.jsx')).default }) },
  {
    element: <BareLayout />,
    children: [
      { path: '/language', element: <LanguagePage /> },
      { path: '/login', element: <LoginPage /> },
      { path: '/login/phone', element: <LoginPhonePage /> },
      { path: '/login/google', element: <GoogleLinkPage /> },
      { path: '/signup', element: <RolePage /> },
      { path: '/signup/done', element: <SignupDonePage /> },
      { path: '/signup/:role', element: <SignupFormPage /> },
    ],
  },
  {
    element: <Layout />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/sell', element: <FarmerOnly page={SellPage} /> },
      { path: '/sell/published/:id', element: <FarmerOnly page={PublishedPage} /> },
      { path: '/my-listings', element: <FarmerOnly page={MyListingsPage} /> },
      { path: '/boost', element: <FarmerOnly page={BoostPage} /> },
      { path: '/explore', element: <ExploreRoute /> },
      { path: '/plans', element: <BuyerOnly page={PlansPage} /> },
      { path: '/contacts', element: <BuyerOnly page={ContactsPage} /> },
      { path: '/requirements', element: <ByRole buyer={MyRequirementsPage} farmer={RequirementsBoardPage} /> },
      { path: '/requirements/new', element: <BuyerOnly page={RequirementFormPage} /> },
      { path: '/requirements/:id/edit', element: <BuyerOnly page={RequirementFormPage} /> },
      { path: '/requirements/:id', element: <ByRole buyer={BuyerRequirementPage} farmer={FarmerRequirementPage} /> },
      { path: '/profile', element: <SignedInOnly page={ProfilePage} /> },
      { path: '/notifications', element: <SignedInOnly page={NotificationsPage} /> },
      { path: '/payments', element: <ByRole buyer={PaymentsPage} farmer={PaymentsPage} /> },
      { path: '/help', element: <SignedInOnly page={HelpPage} /> },
      { path: '/help/new', element: <SignedInOnly page={AskPage} /> },
      { path: '/help/:id', element: <SignedInOnly page={TicketPage} /> },
      { path: '/blog', element: <BlogPage /> },
      { path: '/blog/:slug', element: <ArticlePage /> },
      { path: '/faq', element: <FaqPage /> },
      { path: '/privacy', element: <PolicyPage kind="privacy" /> },
      { path: '/terms', element: <PolicyPage kind="terms" /> },
      { path: '*', element: <ComingSoonPage /> },
    ],
  },
])

function App() {
  return <RouterProvider router={router} />
}

export default App
