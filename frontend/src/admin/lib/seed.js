// The starting (empty) store for the admin sections that are not connected to the server yet:
// buyer requirements, analytics, reports, notifications, content and support. Their pages are
// ready; records appear here once they are added, and later come from the Django API instead.
export function seed(now = Date.now()) {
  return {
    version: 3,
    generatedAt: new Date(now).toISOString(),
    users: [],
    listings: [],
    requirements: [],
    connections: [],
    plans: [],
    subscriptions: [],
    transactions: [],
    blogs: [],
    faqs: [],
    notifications: [],
    tickets: [],
    staff: [],
    roles: [],
    settings: {},
    savedReports: [],
  }
}
