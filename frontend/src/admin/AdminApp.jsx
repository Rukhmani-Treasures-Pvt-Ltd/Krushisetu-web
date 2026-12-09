import { Navigate, Route, Routes, useLocation, useParams } from 'react-router'
import { Loader2 } from 'lucide-react'
import AdminLayout from './layout/AdminLayout.jsx'
import { useDb, useDbReady } from './lib/db.js'
import { personLink } from './lib/derive.js'
import { syncAdmin, useAdmin } from './lib/session.js'
import { LinkButton } from './ui/basics.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import AnalyticsPage from './pages/analytics/AnalyticsPage.jsx'
import ListingDetail from './pages/listings/ListingDetail.jsx'
import ListingForm from './pages/listings/ListingForm.jsx'
import ListingsList from './pages/listings/ListingsList.jsx'
import PeopleList from './pages/people/PeopleList.jsx'
import PersonDetail from './pages/people/PersonDetail.jsx'
import PersonForm from './pages/people/PersonForm.jsx'
import RequirementDetail from './pages/requirements/RequirementDetail.jsx'
import RequirementForm from './pages/requirements/RequirementForm.jsx'
import RequirementsList from './pages/requirements/RequirementsList.jsx'
import ConnectionDetail from './pages/connections/ConnectionDetail.jsx'
import ConnectionForm from './pages/connections/ConnectionForm.jsx'
import ConnectionsList from './pages/connections/ConnectionsList.jsx'
import PlanForm from './pages/plans/PlanForm.jsx'
import PlansList from './pages/plans/PlansList.jsx'
import SubscriptionDetail from './pages/plans/SubscriptionDetail.jsx'
import SubscriptionRevenue from './pages/plans/SubscriptionRevenue.jsx'
import SubscriptionsList from './pages/plans/SubscriptionsList.jsx'
import Settlements from './pages/transactions/Settlements.jsx'
import TransactionDetail from './pages/transactions/TransactionDetail.jsx'
import TransactionsList from './pages/transactions/TransactionsList.jsx'
import CustomReport from './pages/reports/CustomReport.jsx'
import ReportPage from './pages/reports/ReportPage.jsx'
import ReportsOverview from './pages/reports/ReportsOverview.jsx'
import ContentEditor from './pages/content/ContentEditor.jsx'
import ContentList from './pages/content/ContentList.jsx'
import ContentOverview from './pages/content/ContentOverview.jsx'
import NotificationsPage from './pages/NotificationsPage.jsx'
import StaffPage from './pages/staff/StaffPage.jsx'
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

// /admin/users/F000123 opens the farmer or buyer page.
function UserRedirect() {
  const { id } = useParams()
  const user = useDb().users.find((u) => u.id === id)
  return <Navigate to={user ? personLink(user) : '/admin/users'} replace />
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
        <Route path="users" element={<PeopleList />} />
        <Route path="users/new" element={<PersonForm />} />
        <Route path="users/:id" element={<UserRedirect />} />
        {['farmer', 'buyer'].map((role) => [
          <Route key={role} path={`${role}s`} element={<PeopleList key={role} role={role} />} />,
          <Route key={`${role}-new`} path={`${role}s/new`} element={<PersonForm key={role} role={role} />} />,
          <Route key={`${role}-view`} path={`${role}s/:id`} element={<PersonDetail role={role} />} />,
          <Route key={`${role}-edit`} path={`${role}s/:id/edit`} element={<PersonForm role={role} />} />,
        ])}
        <Route path="listings" element={<ListingsList key="all" />} />
        <Route path="listings/verification" element={<ListingsList key="verify" mode="verify" />} />
        <Route path="listings/new" element={<ListingForm key="new" />} />
        <Route path="listings/analytics" element={<AnalyticsPage section="crops" crumbs={[['Dashboard', '/admin'], ['Crop Listings', '/admin/listings'], ['Analytics']]} />} />
        <Route path="listings/:id" element={<ListingDetail />} />
        <Route path="listings/:id/edit" element={<ListingForm key="edit" />} />

        <Route path="requirements" element={<RequirementsList />} />
        <Route path="requirements/new" element={<RequirementForm key="new" />} />
        <Route path="requirements/analytics" element={<AnalyticsPage section="requirements" crumbs={[['Dashboard', '/admin'], ['Buyer Requirements', '/admin/requirements'], ['Analytics']]} />} />
        <Route path="requirements/:id" element={<RequirementDetail />} />
        <Route path="requirements/:id/edit" element={<RequirementForm key="edit" />} />
        <Route path="connections" element={<ConnectionsList key="all" />} />
        <Route path="connections/requests" element={<ConnectionsList key="requests" mode="requests" />} />
        <Route path="connections/new" element={<ConnectionForm />} />
        <Route path="connections/analytics" element={<AnalyticsPage section="connections" crumbs={[['Dashboard', '/admin'], ['Connections', '/admin/connections'], ['Analytics']]} />} />
        <Route path="connections/:id" element={<ConnectionDetail />} />
        <Route path="plans" element={<PlansList />} />
        <Route path="plans/new" element={<PlanForm key="new" />} />
        <Route path="plans/analytics" element={<AnalyticsPage section="subscriptions" crumbs={[['Dashboard', '/admin'], ['Plans & Subscriptions', '/admin/plans'], ['Analytics']]} />} />
        <Route path="plans/:id/edit" element={<PlanForm key="edit" />} />
        <Route path="subscriptions" element={<SubscriptionsList />} />
        <Route path="subscriptions/revenue" element={<SubscriptionRevenue />} />
        <Route path="subscriptions/:id" element={<SubscriptionDetail />} />
        {['verification', 'failed', 'refunds'].map((mode) => (
          <Route key={mode} path={`transactions/${mode}`} element={<TransactionsList key={mode} mode={mode} />} />
        ))}
        <Route path="transactions" element={<TransactionsList key="all" />} />
        <Route path="transactions/settlements" element={<Settlements />} />
        <Route path="transactions/analytics" element={<AnalyticsPage section="revenue" crumbs={[['Dashboard', '/admin'], ['Transactions', '/admin/transactions'], ['Analytics']]} />} />
        <Route path="transactions/:id" element={<TransactionDetail />} />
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
        <Route path="staff" element={<StaffPage />} />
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
