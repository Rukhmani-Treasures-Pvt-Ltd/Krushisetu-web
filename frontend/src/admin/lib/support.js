// Help tickets in the admin panel (/api/admin/support/...): labels and small helpers.

export const topicLabels = {
  account: 'Account / sign-in',
  listing: 'Crop listings',
  requirement: 'Requirements & offers',
  contacts: 'Contacts & credits',
  boost: 'Boost plans',
  payment: 'Payments',
  other: 'Something else',
}
export const topicOptions = Object.entries(topicLabels)

export const statusOptions = [['open', 'Open'], ['in_progress', 'In Progress'], ['resolved', 'Resolved'], ['closed', 'Closed']]
export const priorityOptions = [['high', 'High'], ['medium', 'Medium'], ['low', 'Low']]
export const priorityTone = { high: 'red', medium: 'amber', low: 'gray' }

export const isActive = (t) => t.status === 'open' || t.status === 'in_progress'
// The user wrote last and the ticket is still open: staff owe an answer.
export const needsReply = (t) => isActive(t) && t.waitingOn === 'staff'

export const ticketPath = (t) => `/admin/support/${t.id}`

// Status lines in the conversation are stored as codes (support/flow.py).
const statusWords = Object.fromEntries(statusOptions)
export function eventText(message) {
  const [code, value] = message.text.split(/:(.*)/s)
  const by = message.by ? ` by ${message.by}` : ''
  switch (code) {
    case 'status': return `Status set to ${statusWords[value] ?? value}${by}`
    case 'priority': return `Priority set to ${value}${by}`
    case 'assigned': return message.by === value ? `${value} took the ticket` : `Assigned to ${value}${by}`
    case 'unassigned': return `Unassigned${by}`
    case 'reopened': return 'The user wrote again; ticket reopened'
    case 'closed_by_user': return 'The user closed it (problem solved)'
    case 'auto_closed': return 'Closed automatically: resolved 7 days ago with no reply'
    default: return message.text
  }
}

export const cannedReplies = [
  'Thank you for writing to us. We are looking into it and will update you here soon.',
  'This is fixed now. Please close the app, open it again and try once more.',
  'Could you tell us the crop name and your district, so we can find the listing?',
  'We could not find a problem on our side. Could you tell us the steps you took, so we can try the same?',
]
