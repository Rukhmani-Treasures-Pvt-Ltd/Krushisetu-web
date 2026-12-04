import { createBrowserRouter, Outlet, ScrollRestoration } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import Header from './components/Header.jsx'
import ComingSoonPage from './pages/ComingSoonPage.jsx'
import ExplorePage from './pages/ExplorePage.jsx'
import LandingPage from './pages/LandingPage.jsx'

function Layout() {
  return (
    <>
      <Header />
      <Outlet />
      <ScrollRestoration />
    </>
  )
}

const router = createBrowserRouter([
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
