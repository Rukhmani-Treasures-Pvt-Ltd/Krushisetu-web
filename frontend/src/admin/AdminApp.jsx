import { Navigate, Route, Routes, useLocation } from 'react-router'
import { Loader2 } from 'lucide-react'
import AdminLayout from './layout/AdminLayout.jsx'
import { useDbReady } from './lib/db.js'
import { syncAdmin, useAdmin } from './lib/session.js'
import { LinkButton } from './ui/basics.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import ListingDetail from './pages/listings/ListingDetail.jsx'
import ListingsList from './pages/listings/ListingsList.jsx'
import PeopleList from './pages/people/PeopleList.jsx'
import PersonDetail from './pages/people/PersonDetail.jsx'
import ConnectionsList from './pages/connections/ConnectionsList.jsx'
import PlansList from './pages/plans/PlansList.jsx'
import TransactionsList from './pages/transactions/TransactionsList.jsx'
import StaffPage from './pages/staff/StaffPage.jsx'
import AnalyticsPage from './pages/analytics/AnalyticsPage.jsx'
import RequirementDetail from './pages/requirements/RequirementDetail.jsx'
import RequirementForm from './pages/requirements/RequirementForm.jsx'
import RequirementsList from './pages/requirements/RequirementsList.jsx'
import CustomReport from './pages/reports/CustomReport.jsx'
import ReportPage from './pages/reports/ReportPage.jsx'
import ReportsOverview from './pages/reports/ReportsOverview.jsx'
import ContentEditor from './pages/content/ContentEditor.jsx'
import ContentList from './pages/content/ContentList.jsx'
import ContentOverview from './pages/content/ContentOverview.jsx'
import NotificationsPage from './pages/NotificationsPage.jsx'
import SupportList from './pages/support/SupportList.jsx'
import TicketDetail from './pages/support/TicketDetail.jsx'

// Check the stored staff session with the server once, when the admin panel first loads.
syncAdmin()

// Only signed-in staff see the panel; everyone else goes to the admin login.
function RequireAdmin() {
  const admin = useAdmin()
  const location = useLocation()
  if (!admin) return <Navigate to="/admin/login" replace state={{ from: location.pathname + location.search }} />
  return <AdminLayout />
}

function NotFound() {
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <p className="text-5xl font-bold text-green-700">404</p>
      <h1 className="mt-3 text-xl font-bold text-gray-900">Page not found</h1>
      <p className="mt-1 text-sm text-gray-500">This admin page does not exist.</p>
      <LinkButton to="/admin" className="mt-6">
        Back to Dashboard
      </LinkButton>
    </div>
  )
}

// Dashboard, farmers, buyers, listings, connections, transactions, plans and staff read the live
// database (Django /api/admin/). Requirements, analytics, reports, notifications, content and
// support are ready but not connected yet: they use an empty local store (lib/db.js).
export default function AdminApp() {
  const ready = useDbReady()
  if (!ready)
    return (
      <p className="flex min-h-svh items-center justify-center gap-2 text-sm text-gray-500" role="status">
        <Loader2 className="size-5 animate-spin text-green-700" aria-hidden="true" />
        Loading admin panel…
      </p>
    )
  return (
    <Routes>
      <Route path="login" element={<LoginPage />} />
      <Route element={<RequireAdmin />}>
        <Route index element={<DashboardPage />} />
        <Route path="users" element={<PeopleList key="all" />} />
        <Route path="users/:id" element={<PersonDetail />} />
        {['farmer', 'buyer'].map((role) => [
          <Route key={role} path={`${role}s`} element={<PeopleList key={role} role={role} />} />,
          <Route key={`${role}-view`} path={`${role}s/:id`} element={<PersonDetail role={role} />} />,
        ])}
        <Route path="listings" element={<ListingsList />} />
        <Route path="listings/:id" element={<ListingDetail />} />
        <Route path="connections" element={<ConnectionsList />} />
        <Route path="transactions" element={<TransactionsList />} />
        <Route path="plans" element={<PlansList />} />
        <Route path="staff" element={<StaffPage />} />

        {/* Not connected to the server yet */}
        <Route path="requirements" element={<RequirementsList />} />
        <Route path="requirements/new" element={<RequirementForm key="new" />} />
        <Route path="requirements/analytics" element={<AnalyticsPage section="requirements" crumbs={[['Dashboard', '/admin'], ['Buyer Requirements', '/admin/requirements'], ['Analytics']]} />} />
        <Route path="requirements/:id" element={<RequirementDetail />} />
        <Route path="requirements/:id/edit" element={<RequirementForm key="edit" />} />
        <Route path="reports" element={<ReportsOverview />} />
        <Route path="reports/custom" element={<CustomReport />} />
        {['users', 'crops', 'transactions', 'revenue', 'subscriptions', 'connections', 'requirements'].map((type) => (
          <Route key={type} path={`reports/${type}`} element={<ReportPage key={type} type={type} />} />
        ))}
        <Route path="content" element={<ContentOverview />} />
        {['blogs', 'faqs'].flatMap((type) => [
          <Route key={type} path={'content/' + type} element={<ContentList key={type} type={type} />} />,
          <Route key={type + '-new'} path={'content/' + type + '/new'} element={<ContentEditor key={type + '-new'} type={type} />} />,
          <Route key={type + '-edit'} path={'content/' + type + '/:id'} element={<ContentEditor key={type + '-edit'} type={type} />} />,
        ])}
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="support" element={<SupportList />} />
        <Route path="support/:id" element={<TicketDetail />} />
        <Route path="analytics" element={<AnalyticsPage key="overview" />} />
        {['users', 'crops', 'requirements', 'connections', 'revenue', 'subscriptions', 'performance'].map((s) => (
          <Route key={s} path={`analytics/${s}`} element={<AnalyticsPage key={s} section={s} />} />
        ))}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
