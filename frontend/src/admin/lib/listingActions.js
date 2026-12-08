// Admin changes to crop listings and buyer requirements.
import { confirmAction } from './confirm.js'
import { removeRecord, updateMany, updateRecord } from './db.js'
import { cropImage } from './derive.js'
import { toast } from './toast.js'

export function listingPhotos(listing) {
  if (listing.photoUrls?.length) return listing.photoUrls
  const image = cropImage(listing.crop)
  return image ? Array.from({ length: listing.photos || 1 }, () => image) : []
}

export function approveListings(ids) {
  updateMany('listings', ids, { status: 'active', verified: true, rejectReason: '', reviewedAt: new Date().toISOString() })
  toast(ids.length === 1 ? `${ids[0]} approved` : `${ids.length} listings approved`)
}

export async function rejectListings(ids) {
  const reason = await confirmAction({
    title: ids.length === 1 ? `Reject ${ids[0]}?` : `Reject ${ids.length} listings?`,
    text: 'The farmer is told why, and can fix and resubmit.',
    danger: true,
    confirmLabel: 'Reject',
    reason: 'Reason for rejection',
  })
  if (reason === false) return
  updateMany('listings', ids, { status: 'rejected', verified: false, rejectReason: reason, reviewedAt: new Date().toISOString() })
  toast(ids.length === 1 ? `${ids[0]} rejected` : `${ids.length} listings rejected`)
}

export function setListingStatus(ids, status) {
  updateMany('listings', ids, { status })
  toast(`${ids.length === 1 ? ids[0] : `${ids.length} listings`} marked ${status}`)
}

export async function deleteListing(listing, after) {
  const ok = await confirmAction({ title: `Delete ${listing.id}?`, text: 'The listing is removed for buyers. Connections already made stay.', danger: true, confirmLabel: 'Delete' })
  if (ok === false) return
  removeRecord('listings', listing.id)
  toast(`${listing.id} deleted`)
  after?.()
}

export function setRequirementStatus(ids, status) {
  updateMany('requirements', ids, { status })
  toast(`${ids.length === 1 ? ids[0] : `${ids.length} requirements`} marked ${status.replace('_', ' ')}`)
}

export async function deleteRequirement(requirement, after) {
  const ok = await confirmAction({ title: `Delete ${requirement.id}?`, text: 'Farmers will no longer see this requirement.', danger: true, confirmLabel: 'Delete' })
  if (ok === false) return
  removeRecord('requirements', requirement.id)
  toast(`${requirement.id} deleted`)
  after?.()
}

export function setResponseStatus(requirement, farmerId, status) {
  updateRecord('requirements', requirement.id, (q) => ({ responses: q.responses.map((r) => (r.farmerId === farmerId ? { ...r, status } : r)) }))
  toast(`Response marked ${status.replace('_', ' ')}`)
}
