// Changes an admin can make to farmers and buyers, with confirmation and a toast.
import { confirmAction } from './confirm.js'
import { removeRecord, setCollection, updateMany, updateRecord } from './db.js'
import { toast } from './toast.js'

const label = (user) => user.company ? `${user.name} (${user.company})` : user.name

export function verifyUser(user) {
  updateRecord('users', user.id, (u) => ({ verified: true, status: u.status === 'pending' ? 'active' : u.status }))
  toast(`${user.name} is now verified`)
}

export async function setUserStatus(user, status) {
  const words = { blocked: ['Block', 'They will not be able to sign in or contact anyone.'], inactive: ['Deactivate', 'Their listings and requirements are hidden until reactivated.'], active: ['Activate', 'They can sign in and use KrushiSetu again.'] }
  const [verb, text] = words[status]
  const reason = await confirmAction({
    title: `${verb} ${label(user)}?`,
    text,
    danger: status !== 'active',
    confirmLabel: verb,
    reason: status === 'blocked' ? 'Reason for blocking (shared with the user)' : undefined,
  })
  if (reason === false) return
  updateRecord('users', user.id, (u) => ({
    status,
    notes: reason ? [...u.notes, { id: `${u.id}-n${Date.now()}`, text: `Blocked: ${reason}`, by: 'Admin', at: new Date().toISOString() }] : u.notes,
  }))
  toast(`${user.name}: ${status === 'blocked' ? 'blocked' : status === 'inactive' ? 'deactivated' : 'activated'}`)
}

export async function deleteUser(user, after) {
  const ok = await confirmAction({ title: `Delete ${label(user)}?`, text: 'This removes the account permanently. Their past transactions stay in reports.', danger: true, confirmLabel: 'Delete' })
  if (ok === false) return
  removeRecord('users', user.id)
  setCollection('listings', (list) => list.filter((l) => l.farmerId !== user.id))
  setCollection('requirements', (list) => list.filter((q) => q.buyerId !== user.id))
  toast(`${user.name} deleted`)
  after?.()
}

export function bulkUsers(ids, patch, message) {
  updateMany('users', ids, patch)
  toast(message.replace('{n}', ids.length))
}

export function addNote(user, text, by, { quiet = false } = {}) {
  updateRecord('users', user.id, (u) => ({ notes: [...u.notes, { id: `${u.id}-n${Date.now()}`, text, by, at: new Date().toISOString() }] }))
  if (!quiet) toast('Note added')
}

export function setDocumentStatus(user, docId, status) {
  updateRecord('users', user.id, (u) => ({ documents: u.documents.map((d) => (d.id === docId ? { ...d, status } : d)) }))
  toast(`Document ${status}`)
}

// Downloads one user's data as JSON (for "Export user data").
export function exportUserData(db, user) {
  const data = {
    profile: user,
    listings: db.listings.filter((l) => l.farmerId === user.id),
    requirements: db.requirements.filter((q) => q.buyerId === user.id),
    connections: db.connections.filter((c) => c.farmerId === user.id || c.buyerId === user.id),
    subscriptions: db.subscriptions.filter((s) => s.userId === user.id),
    transactions: db.transactions.filter((t) => t.userId === user.id),
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${user.id}-data.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  toast('User data exported')
}
