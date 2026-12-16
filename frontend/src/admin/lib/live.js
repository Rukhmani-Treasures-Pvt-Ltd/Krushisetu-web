// Labels and actions for the admin pages that run on the live database (Django /api/admin/).
import { Ban, CheckCircle2, EyeOff, Lock, ShoppingCart, Trash2 } from 'lucide-react'
import { sellCategories, units } from '../../data/sellOptions.js'
import { confirmAction } from './confirm.js'
import { problem, refresh, send } from './server.js'
import { toast } from './toast.js'

export const categoryLabel = (id) => sellCategories.find((c) => c.id === id)?.label ?? id
export const categoryOptions = sellCategories.map((c) => [c.id, c.label])
export const unitLabel = (id) => units.find((u) => u.id === id)?.label ?? id

export const listingStatusLabels = { active: 'Live', inactive: 'Hidden', sold: 'Sold', rejected: 'Rejected', deleted: 'Deleted' }
export const creditReasonLabels = { pack: 'Pack bought', unlock: 'Number unlocked', staff: 'Changed by staff', refund: 'Pack refunded' }
export const roleLabel = (role) => ({ farmer: 'Farmer', buyer: 'Buyer' })[role] ?? role

// Admin page of a farmer or buyer reference ({ id, role }); null when the account was removed.
export const userPath = (user) => (user?.id ? `/admin/${user.role === 'buyer' ? 'buyers' : 'farmers'}/${user.id}` : null)
export const listingPath = (listing) => `/admin/listings/${listing.id}`

// "Photo unclear" -> "Photo unclear." so a reason can be followed by another sentence.
export const sentence = (text) => (text && !/[.!?]$/.test(text.trim()) ? `${text.trim()}.` : text)

export const isBoosted = (listing) => Boolean(listing.boostedUntil) && Date.parse(listing.boostedUntil) > Date.now()

// Staff actions (from the activity log) as timeline events.
export const activityEvents = (activity) => activity.map((a) => ({ at: a.createdAt, kind: 'note', title: a.actor, text: a.summary }))

// The status changes staff can make from a listing's current status (deleted ones stay deleted).
export function statusChoices(listing) {
  if (listing.status === 'deleted') return []
  return [
    listing.status !== 'active' && { status: 'active', label: 'Make Live', icon: CheckCircle2 },
    listing.status !== 'inactive' && { status: 'inactive', label: 'Hide', icon: EyeOff },
    listing.status !== 'sold' && { status: 'sold', label: 'Mark as Sold', icon: ShoppingCart },
    listing.status !== 'rejected' && { status: 'rejected', label: 'Reject', icon: Ban, danger: true },
    { status: 'deleted', label: 'Delete', icon: Trash2, danger: true },
  ].filter(Boolean)
}

// Pages that may show what just changed.
const reloadAll = () => refresh('/admin/')

async function run(action, success) {
  try {
    const result = await action()
    toast(success(result))
    reloadAll()
    return result
  } catch (error) {
    toast(problem(error), 'error')
    return null
  }
}

const STATUS_ACTIONS = {
  active: { verb: 'Make live', done: 'made live', text: 'Buyers can see and contact the farmer again.' },
  inactive: { verb: 'Hide', done: 'hidden', text: 'Buyers will not see it. The farmer still sees it in My Listings.' },
  sold: { verb: 'Mark as sold', done: 'marked as sold', text: 'It leaves Explore and shows as sold to the farmer.' },
  rejected: { verb: 'Reject', done: 'rejected', text: 'Buyers will not see it. The farmer sees your reason and can fix the listing to put it live again.' },
  deleted: { verb: 'Delete', done: 'deleted', text: 'It is removed for the farmer and for buyers. Contacts already made stay.' },
}
export const statusAction = (status) => STATUS_ACTIONS[status]

// Changes the status of one or more listings: [{ id, title }].
export async function changeListingStatus(listings, status) {
  const { verb, done, text } = STATUS_ACTIONS[status]
  const one = listings.length === 1
  const name = one ? `“${listings[0].title}”` : `${listings.length} listings`
  const reason = await confirmAction({
    title: `${verb} ${name}?`,
    text,
    danger: status === 'rejected' || status === 'deleted',
    confirmLabel: verb,
    reason: status === 'rejected' ? 'Reason (the farmer sees this)' : undefined,
  })
  if (reason === false) return null
  return run(
    () => send('/admin/listings/status/', { ids: listings.map((l) => Number(l.id)), status, reason }),
    ({ updated, skipped }) => {
      const count = updated.length === 1 && one ? name : `${updated.length} listing${updated.length === 1 ? '' : 's'}`
      return `${count} ${done}${skipped.length ? ` (${skipped.length} skipped: already ${listingStatusLabels[status].toLowerCase()} or deleted)` : ''}`
    },
  )
}

export async function blockUser(user) {
  const reason = await confirmAction({
    title: `Block ${user.name}?`,
    text: 'They are signed out at once and cannot log in until unblocked. Their live listings stay visible.',
    danger: true,
    confirmLabel: 'Block',
    reason: 'Reason for blocking (kept in the activity log)',
  })
  if (reason === false) return null
  return run(() => send(`/admin/users/${user.id}/block/`, { reason }), () => `${user.name} blocked`)
}

export async function unblockUser(user) {
  const ok = await confirmAction({ title: `Unblock ${user.name}?`, text: 'They can log in with their mobile number again.', confirmLabel: 'Unblock' })
  if (ok === false) return null
  return run(() => send(`/admin/users/${user.id}/block/`, undefined, 'DELETE'), () => `${user.name} unblocked`)
}

// change: credits to add (positive) or remove (negative). Throws ApiError, so the form can show it.
export async function changeCredits(user, change, note) {
  const entry = await send(`/admin/users/${user.id}/credits/`, { change, note })
  toast(`${change > 0 ? `Added ${change}` : `Removed ${-change}`} credit${Math.abs(change) === 1 ? '' : 's'}. New balance: ${entry.balanceAfter}`)
  reloadAll()
  return entry
}

export async function saveStaff(member, fields) {
  const result = member ? await send(`/admin/staff/${member.id}/`, fields, 'PATCH') : await send('/admin/staff/', fields)
  toast(member ? `${result.name} updated` : `${result.name} added`)
  reloadAll()
  return result
}

export async function setStaffActive(member, active) {
  const ok = await confirmAction({
    title: `${active ? 'Activate' : 'Deactivate'} ${member.name}?`,
    text: active ? 'They can sign in to the admin panel again.' : 'They are signed out and cannot sign in to the admin panel.',
    danger: !active,
    confirmLabel: active ? 'Activate' : 'Deactivate',
  })
  if (ok === false) return null
  return run(() => send(`/admin/staff/${member.id}/`, { isActive: active }, 'PATCH'), () => `${member.name} ${active ? 'activated' : 'deactivated'}`)
}

// ---------- buyer requirements ----------

export const requirementStatusLabels = { open: 'Open', expired: 'Expired', closed: 'Closed', hidden: 'Hidden' }
export const requirementPath = (requirement) => `/admin/requirements/${requirement.id}`

// What staff can do from a requirement's status. An expired one is still "open" in the database,
// so it can be closed or hidden but not reopened.
export function requirementChoices(requirement) {
  return [
    requirement.status !== 'open' && requirement.status !== 'expired' && { status: 'open', label: 'Reopen', icon: CheckCircle2 },
    requirement.status !== 'closed' && { status: 'closed', label: 'Close', icon: Lock },
    requirement.status !== 'hidden' && { status: 'hidden', label: 'Hide', icon: EyeOff, danger: true },
  ].filter(Boolean)
}

const REQUIREMENT_ACTIONS = {
  open: { verb: 'Reopen', done: 'reopened', text: 'Farmers can see it and send offers again until the needed-by date.' },
  closed: { verb: 'Close', done: 'closed', text: 'Farmers stop seeing it. The buyer can reopen it.' },
  hidden: { verb: 'Hide', done: 'hidden', text: 'Farmers stop seeing it and the buyer cannot reopen it. The buyer sees your reason.' },
}

// Changes the status of one or more requirements: [{ id, title }].
export async function changeRequirementStatus(rows, status) {
  const { verb, done, text } = REQUIREMENT_ACTIONS[status]
  const one = rows.length === 1
  const name = one ? `“${rows[0].title}” (#${rows[0].id})` : `${rows.length} requirements`
  const reason = await confirmAction({
    title: `${verb} ${name}?`,
    text,
    danger: status === 'hidden',
    confirmLabel: verb,
    reason: status === 'hidden' ? 'Reason (the buyer sees this)' : undefined,
  })
  if (reason === false) return null
  return run(
    () => send('/admin/requirements/status/', { ids: rows.map((r) => Number(r.id)), status, reason }),
    ({ updated, skipped }) => {
      const count = updated.length === 1 && one ? name : `${updated.length} requirement${updated.length === 1 ? '' : 's'}`
      return `${count} ${done}${skipped.length ? ` (${skipped.length} skipped: already ${requirementStatusLabels[status].toLowerCase()})` : ''}`
    },
  )
}
