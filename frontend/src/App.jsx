import { createBrowserRouter, Navigate, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import BackToTop from './components/BackToTop.jsx'
import Header from './components/Header.jsx'
import { ListingDialogHost } from './components/ListingDialog.jsx'
import { TestCheckoutHost } from './components/TestCheckout.jsx'
import { useAccount } from './lib/account.js'
import { chooseLanguageFirst } from './lib/language.js'
import ComingSoonPage from './pages/ComingSoonPage.jsx'
import ExplorePage from './pages/ExplorePage.jsx'
import LandingPage from './pages/LandingPage.jsx'
import PolicyPage from './pages/PolicyPage.jsx'
import NotificationsPage from './pages/NotificationsPage.jsx'
import PaymentsPage from './pages/PaymentsPage.jsx'
import ArticlePage from './pages/content/ArticlePage.jsx'
import BlogPage from './pages/content/BlogPage.jsx'
import FaqPage from './pages/content/FaqPage.jsx'
import AskPage from './pages/help/AskPage.jsx'
import HelpPage from './pages/help/HelpPage.jsx'
import TicketPage from './pages/help/TicketPage.jsx'
import ProfilePage from './pages/ProfilePage.jsx'
import LanguagePage from './pages/auth/LanguagePage.jsx'
import LoginPage from './pages/auth/LoginPage.jsx'
import GoogleLinkPage from './pages/auth/GoogleLinkPage.jsx'
import LoginPhonePage from './pages/auth/LoginPhonePage.jsx'
import RolePage from './pages/auth/RolePage.jsx'
import SignupDonePage from './pages/auth/SignupDonePage.jsx'
import SignupFormPage from './pages/auth/SignupFormPage.jsx'
import BuyerHomePage from './pages/buyer/BuyerHomePage.jsx'
import BuyerRequirementPage from './pages/buyer/BuyerRequirementPage.jsx'
import ContactsPage from './pages/buyer/ContactsPage.jsx'
import MyRequirementsPage from './pages/buyer/MyRequirementsPage.jsx'
import PlansPage from './pages/buyer/PlansPage.jsx'
import RequirementFormPage from './pages/buyer/RequirementFormPage.jsx'
import BoostPage from './pages/farmer/BoostPage.jsx'
import DashboardPage from './pages/farmer/DashboardPage.jsx'
import FarmerRequirementPage from './pages/farmer/FarmerRequirementPage.jsx'
import MyListingsPage from './pages/farmer/MyListingsPage.jsx'
import PublishedPage from './pages/farmer/PublishedPage.jsx'
import RequirementsBoardPage from './pages/farmer/RequirementsBoardPage.jsx'
import SellPage from './pages/farmer/SellPage.jsx'

// Each page fades in when the path changes.
function Page() {
  const { pathname } = useLocation()
  return (
    <div key={pathname} className="animate-page">
      <Outlet />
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
