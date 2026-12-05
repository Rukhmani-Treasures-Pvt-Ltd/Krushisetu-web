import { createBrowserRouter, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import BackToTop from './components/BackToTop.jsx'
import Header from './components/Header.jsx'
import ComingSoonPage from './pages/ComingSoonPage.jsx'
import ExplorePage from './pages/ExplorePage.jsx'
import LandingPage from './pages/LandingPage.jsx'
import LoginPage from './pages/auth/LoginPage.jsx'
import LoginPhonePage from './pages/auth/LoginPhonePage.jsx'
import RolePage from './pages/auth/RolePage.jsx'
import SignupDonePage from './pages/auth/SignupDonePage.jsx'
import SignupFormPage from './pages/auth/SignupFormPage.jsx'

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
      <BackToTop />
      <ScrollRestoration />
    </>
  )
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
  {
    element: <BareLayout />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/login/phone', element: <LoginPhonePage /> },
      { path: '/signup', element: <RolePage /> },
      { path: '/signup/done', element: <SignupDonePage /> },
      { path: '/signup/:role', element: <SignupFormPage /> },
    ],
  },
  {
    element: <Layout />,
    children: [
      { path: '/', element: <LandingPage /> },
      { path: '/explore', element: <ExplorePage /> },
      { path: '*', element: <ComingSoonPage /> },
    ],
  },
])

function App() {
  return <RouterProvider router={router} />
}

export default App
